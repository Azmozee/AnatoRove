import React from "react";
import type { Metadata } from "next";
import { SettingsWorkspace } from "@/features/settings/components/SettingsWorkspace";

export const metadata: Metadata = {
  title: "Settings",
};

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  return <SettingsWorkspace />;
}
