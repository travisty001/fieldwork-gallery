"""Publish a refined scan and confirm that the live inspection catalog serves it."""
import hashlib, json, re, shutil, subprocess, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://pub-ee29ee8d5c934b6d97bd0be2926bf31d.r2.dev/models/'
SITE = 'https://travisty001.github.io/fieldwork-gallery/'
REMOTE = 'git@github.com:travisty001/fieldwork-gallery.git'

def run(*args, cwd=ROOT):
    return subprocess.check_output(args, cwd=cwd, text=True).strip()

def verify(url, digest):
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp)/'model.glb'
        headers = run('curl','-fsSL','--retry','3','--max-time','240','-H',
                      'Origin: https://travisty001.github.io','-D','-','-o',dst,url)
        if not re.search(r'(?im)^access-control-allow-origin: *(https://travisty001\.github\.io|\*)\s*$',headers):
            raise RuntimeError('Cloudflare did not allow FieldWork access')
        if hashlib.sha256(dst.read_bytes()).hexdigest() != digest:
            raise RuntimeError('Cloudflare checksum mismatch')

def publish(path, title):
    path = Path(path).resolve()
    slug = re.sub('[^a-z0-9]+','-',title.lower()).strip('-')
    if not slug:
        raise ValueError('Supply a specimen name with --title')
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    run('node','--input-type=module','-e',"""
import {inspectGLB} from './src/data.js';
import fs from 'node:fs';
const b=fs.readFileSync(process.argv[1]);
inspectGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
""",path)
    run('git','fetch',REMOTE,'main')
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)/'catalog'
        run('git','worktree','add','--detach',work,'FETCH_HEAD')
        try:
            catalog = work/'public/specimens.json'
            data = json.loads(catalog.read_text())
            rows = data['specimens']
            row = next((r for r in rows if r.get('sha256') == digest),None)
            if row is None:
                if any(r['title'].casefold()==title.casefold() for r in rows):
                    raise ValueError('Title already used for another scan. Choose a distinct --title.')
                key = slug+'-'+digest[:16]+'.glb'
                url = BASE+key
                wr = shutil.which('wrangler') or next((Path.home()/'.npm/_npx').glob('*/node_modules/.bin/wrangler'),None)
                if not wr:
                    raise RuntimeError('Install and sign in to Wrangler')
                subprocess.run([wr,'r2','object','put','fieldwork-models/models/'+key,
                                '--remote','--file',path,'--content-type','model/gltf-binary'],cwd=work,check=True)
                verify(url,digest)
                number = 1+max(int(r['id'][3:]) for r in rows if re.fullmatch('TD-[0-9]+',r['id']))
                row = dict(id=f'TD-{number:03}',title=title,file=url,images=[],sha256=digest,
                           scan='Standard model refinement. Original mesh and normal map preserved.')
                rows.append(row)
                catalog.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
                with (work/'CHECKSUMS.txt').open('a') as f:
                    f.write(f'{digest}  {url}\n')
                run('git','add','public/specimens.json','CHECKSUMS.txt',cwd=work)
                run('git','-c','user.name=FieldWork Automation','-c','user.email=fieldwork@users.noreply.github.com',
                    'commit','-m',f"Register {title} as {row['id']}",cwd=work)
                run('git','push',REMOTE,'HEAD:main',cwd=work)
            else:
                verify(row['file'],digest)
        finally:
            run('git','worktree','remove','--force',work)
    for attempt in range(36):
        try:
            live = json.loads(run('curl','-fsSL','--max-time','15',SITE+'specimens.json?v='+str(time.time_ns())))
            if any(all(r.get(k)==row[k] for k in ('id','title','file','sha256')) for r in live['specimens']):
                print('Ready for inspection:',row['id'],row['title'],SITE,row['file'])
                return
        except (subprocess.CalledProcessError,ValueError,KeyError):
            pass
        time.sleep(5)
    raise RuntimeError('Live catalog not verified. Retry with --publish-only.')
