import { lstatSync, mkdirSync, openSync, readSync, closeSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

type Scope = 'source' | 'docs';
type Page = { path: string; markdown: string };
const fragmentSize = 6000;

function safePath(relative: string) {
  return relative.split('/').every((part) => part && part !== '.' && part !== '..' &&
    part.toLowerCase() !== '.git' && !/[\\\x00-\x1f\x7f]/.test(part));
}

function regularPath(root: string, relative: string) {
  const parts = relative.split('/');
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const entry = lstatSync(current, { throwIfNoEntry: false });
    if (entry && !(index === parts.length - 1 ? entry.isFile() : entry.isDirectory())) {
      throw new Error(`Expected a regular file path: ${relative}`);
    }
  }
  return current;
}

export async function generateWithAgents(options: {
  installation: string;
  root: string;
  docs: string;
  flatWiki: boolean;
  apiKey: string;
  model: string;
  prompt: string;
  before: string | undefined;
  after: string;
  git: (args: string[]) => string;
}) {
  const { installation, root, docs, flatWiki, apiKey, model, prompt, before, after, git } = options;
  const roots = { source: root, docs };
  const tracked = [...new Set(git(['ls-files', '--cached', '-z']).split('\0').filter(safePath))];
  const docsPrefix = path.relative(root, docs) + '/';
  const files = {
    source: tracked,
    docs: flatWiki
      ? readdirSync(docs, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(docs, path.join(entry.parentPath, entry.name)))
        .filter(safePath).sort()
      : tracked.filter((name) => name.startsWith(docsPrefix)).map((name) => name.slice(docsPrefix.length)),
  };
  const sourcePaths = { source: new Set(files.source), docs: new Set(files.docs) };

  function list(scope: Scope, query: string, offset: number) {
    const matches = files[scope].filter((name) => name.toLowerCase().includes(query.toLowerCase()));
    const paths = matches.slice(offset, offset + 50);
    return { paths, nextOffset: offset + paths.length < matches.length ? offset + paths.length : null };
  }

  function read(scope: Scope, relative: string, offset: number) {
    if (!sourcePaths[scope].has(relative)) return { error: 'No such file. Use list_files.' };
    try {
      const filename = regularPath(roots[scope], relative);
      const fd = openSync(filename, 'r');
      try {
        const buffer = Buffer.alloc(fragmentSize + 4);
        const size = readSync(fd, buffer, 0, buffer.length, offset);
        if (buffer.subarray(0, size).includes(0)) return { error: 'Binary file.' };
        let end = Math.min(size, fragmentSize);
        if (size > end) {
          while (end > 0 && (buffer[end] & 0xc0) === 0x80) end--;
          if (!end) return { error: 'Invalid UTF-8 text.' };
        }
        return { text: buffer.toString('utf8', 0, end), nextOffset: size > end ? offset + end : null };
      } finally {
        closeSync(fd);
      }
    } catch {
      return { error: 'Unable to read this regular file.' };
    }
  }

  function diff(relative: string, offset: number) {
    if (!before) return { error: 'No push baseline. Inspect the current source.' };
    if (relative && !safePath(relative)) return { error: 'Invalid source path.' };
    try {
      const args = relative
        ? ['diff', '--no-ext-diff', '--no-textconv', before, after, '--', `:(top,literal)${relative}`]
        : ['diff', '--name-only', '-z', before, after];
      const raw = git(args);
      const value = relative ? raw : raw.split('\0').filter(Boolean).map((name) => JSON.stringify(name)).join('\n');
      return {
        text: value.slice(offset, offset + fragmentSize),
        nextOffset: offset + fragmentSize < value.length ? offset + fragmentSize : null,
      };
    } catch {
      return { error: 'Diff unavailable or too large. Inspect individual source files.' };
    }
  }

  const loader = pathToFileURL(path.join(installation, 'generate.mjs'));
  const runtime = await import(loader.href) as {
    generateWithAgents(input: {
      apiKey: string; model: string; prompt: string;
      list: typeof list; read: typeof read; diff: typeof diff;
    }): Promise<Page[]>;
  };
  const pages = await runtime.generateWithAgents({ apiKey, model, prompt, list, read, diff });

  const destinations = new Set<string>();
  const updates = pages.map(({ path: relative, markdown }) => {
    if (!safePath(relative) || !/\.md$/i.test(relative) || (flatWiki && relative.includes('/'))) {
      throw new Error(`Invalid generated Markdown page path: ${JSON.stringify(relative)}`);
    }
    const filename = regularPath(docs, relative);
    const key = filename.toLowerCase();
    if (destinations.has(key)) throw new Error(`Duplicate generated page: ${relative}`);
    destinations.add(key);
    return { filename, markdown };
  });
  for (const { filename, markdown } of updates) {
    mkdirSync(path.dirname(filename), { recursive: true });
    writeFileSync(filename, markdown, 'utf8');
  }
}
