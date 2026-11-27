"""Extract one domestic-dog scan from the published 51 GB Figshare ZIP64."""
import io
import subprocess
import zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
SIZE=51420400577
URL='https://ndownloader.figshare.com/files/47187529'
NAME='026_A_BORD.nii.gz'

class Archive(io.RawIOBase):
    def __init__(self):self.position=0
    def seekable(self):return True
    def tell(self):return self.position
    def seek(self,offset,whence=0):
        self.position=offset+(0,self.position,SIZE)[whence]
        if self.position<0:raise ValueError('negative seek')
        return self.position
    def read(self,count=-1):
        n=SIZE-self.position if count<0 else min(count,SIZE-self.position)
        if n<=0:return b''
        if n>350_000_000:raise ValueError('range exceeds single scan budget')
        start=self.position
        data=subprocess.check_output(['curl.exe','-fsSL','--retry','2','--max-time','240',
            '--max-filesize',str(n+1),'-r',f'{start}-{start+n-1}',URL+f'?range_start={start}'])
        if len(data)!=n:raise IOError('range length mismatch')
        self.position+=n
        return data

if __name__=='__main__':
    with zipfile.ZipFile(Archive()) as archive:
        entry=next(i for i in archive.infolist() if i.filename.split('/')[-1].lower()==NAME.lower())
        print(entry.filename,entry.file_size,hex(entry.CRC),flush=True)
        data=archive.read(entry)
        (ROOT/'sources'/NAME).write_bytes(data)
