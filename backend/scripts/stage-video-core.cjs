const fs = require('node:fs');
const path = require('node:path');
const source = path.resolve(__dirname, '../../frontend/src/modules/video-studio/core');
const target = path.resolve(__dirname, '../video-studio-core');
const names = ['index.mjs', 'catalog.mjs', 'renderer.mjs'];
const check = process.argv.includes('--check');
if (fs.existsSync(source)) {
  if (!check) fs.mkdirSync(target, {recursive:true});
  for (const name of names) {
    const data = fs.readFileSync(path.join(source, name));
    if (check) {
      if (!fs.existsSync(path.join(target,name)) || !data.equals(fs.readFileSync(path.join(target,name))))
        throw new Error('Video core snapshot differs: ' + name + '. Run node scripts/stage-video-core.cjs.');
    } else fs.writeFileSync(path.join(target,name), data);
  }
} else {
  for (const name of names) if (!fs.existsSync(path.join(target,name))) throw new Error('Bundled video core is missing: ' + name);
}
