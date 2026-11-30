import { NextRequest } from "next/server";
import { dbQuery, toBool } from "@/server/db/pool";
import {
  handleApiError,
  privateJson,
  requireAuthenticatedUser,
} from "@/server/http/apiHelpers";
import { isValidUuid } from "@/server/security/sanitize";
import {
  computeWeakTopics,
  getUserAdaptiveRecordsForDocs,
} from "@/server/study/adaptiveLearning";
import { listSavedQuestionsForDocuments } from "@/server/study/questionBank";

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser();
  if (!auth.ok) return auth.response;

  try {
    const rawDocs = req.nextUrl.searchParams.get("documentIds") ?? "";
    const documentIds = rawDocs
      .split(",")
      .map((s) => s.trim())
      .filter((s) => isValidUuid(s))
      .slice(0, 3);

    if (documentIds.length === 0) {
      return privateJson({
        totalExamQuestions: 0,
        totalIdentificationQuestions: 0,
        unseenExamQuestions: 0,
        incorrectExamQuestions: 0,
        topics: [],
        weakTopics: [],
        exhausted: false,
      });
    }

    const [examQs, identQs, recordsMap] = await Promise.all([
      listSavedQuestionsForDocuments({
        userId: auth.user.id,
        documentIds,
        isIdentification: false,
      }),
      listSavedQuestionsForDocuments({
        userId: auth.user.id,
        documentIds,
        isIdentification: true,
      }),
      getUserAdaptiveRecordsForDocs(auth.user.id, documentIds),
    ]);

    let unseenExamQuestions = 0;
    let incorrectExamQuestions = 0;
    const topicSet = new Set<string>();

    for (const q of examQs) {
      topicSet.add(q.topic);
      const rec = recordsMap.get(q.id);
      if (!rec || rec.attemptCount === 0) {
        unseenExamQuestions += 1;
      } else if (!rec.lastResult || rec.incorrectCount > rec.correctCount) {
        incorrectExamQuestions += 1;
      }
    }

    const placeholders = documentIds.map((_, i) => `$${i + 2}`).join(", ");
    const bankRes = await dbQuery<{ exhausted: boolean | number }>(
      `SELECT exhausted FROM question_banks WHERE user_id = $1 AND document_id IN (${placeholders})`,
      [auth.user.id, ...documentIds]
    );
    const exhausted =
      bankRes.rows.length > 0 && bankRes.rows.every((r) => toBool(r.exhausted));

    const weakTopics = computeWeakTopics(recordsMap.values());

    return privateJson({
      totalExamQuestions: examQs.length,
      totalIdentificationQuestions: identQs.length,
      unseenExamQuestions,
      incorrectExamQuestions,
      topics: Array.from(topicSet).sort(),
      weakTopics,
      exhausted,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
