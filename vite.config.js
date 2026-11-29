import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';

// `import url from './x.png?datauri'` -> the file as a base64 data URI string,
// identical in dev and in the production build. (The logo has to be a data URI
// because PDF / PNG export draws it onto a canvas.)
function dataUri() {
  return {
    name: 'data-uri-import',
    enforce: 'pre',
    async resolveId(id, importer) {
      if (!id.endsWith('?datauri')) return null;
      const r = await this.resolve(id.slice(0, -'?datauri'.length), importer, { skipSelf: true });
      return r ? r.id + '?datauri' : null;
    },
    load(id) {
      if (!id.endsWith('?datauri')) return null;
      const file = id.slice(0, -'?datauri'.length);
      const ext = file.split('.').pop().toLowerCase();
      const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
      const b64 = fs.readFileSync(file).toString('base64');
      return `export default ${JSON.stringify(`data:${mime};base64,${b64}`)};`;
    },
  };
}

// base './' keeps asset URLs relative, so the built /dist folder works from
// any path: a domain root, a sub-folder on your blog host, or GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [dataUri(), react()],
});
