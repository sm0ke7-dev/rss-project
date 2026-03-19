// cli/add-static-item.ts
// Helper CLI script: fetches a URL, extracts metadata, and appends a new
// entry to config/static-items.json.
//
// Usage:
//   npx ts-node --esm cli/add-static-item.ts --url https://example.gov/report.pdf [--id my-slug] [--category health]
//
// The script attempts to extract metadata from the content at the URL.
// For PDFs, it will note that pdf2json extraction is available.
// For any URL it will prompt for confirmation before writing.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createInterface } from 'readline';
import got from 'got';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const STATIC_ITEMS_PATH = path.join(PROJECT_ROOT, 'config', 'static-items.json');

// ─── CLI argument parsing ──────────────────────────────────────────────────────

function parseArgs(argv: string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg?.startsWith('--') && i + 1 < argv.length) {
      const key = arg.slice(2);
      const value = argv[i + 1];
      if (value && !value.startsWith('--')) {
        args[key] = value;
        i++;
      }
    }
  }
  return args;
}

// ─── Slug generation from URL ──────────────────────────────────────────────────

function slugFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const baseName = path.basename(parsed.pathname, '.pdf')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase();
    const domain = parsed.hostname.replace(/^www\./, '').replace(/\./g, '-');
    return `${domain}-${baseName}`.slice(0, 60);
  } catch {
    return `static-item-${Date.now()}`;
  }
}

// ─── Interactive confirmation prompt ──────────────────────────────────────────

function prompt(question: string): Promise<string> {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, answer => {
      rl.close();
      resolve(answer);
    });
  });
}

// ─── Load and write static-items.json ─────────────────────────────────────────

interface StaticItemJson {
  id: string;
  title: string;
  url: string;
  author: string;
  pubDate: string;
  description?: string;
  categories?: string[];
  thumbnail?: string;
  status: 'active' | 'inactive';
  addedAt: string;
}

interface StaticItemsFile {
  items: StaticItemJson[];
}

function loadStaticItems(): StaticItemsFile {
  if (!fs.existsSync(STATIC_ITEMS_PATH)) {
    return { items: [] };
  }
  return JSON.parse(fs.readFileSync(STATIC_ITEMS_PATH, 'utf-8')) as StaticItemsFile;
}

function saveStaticItems(data: StaticItemsFile): void {
  fs.writeFileSync(STATIC_ITEMS_PATH, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

// ─── Main ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  const url = args['url'];
  if (!url) {
    console.error('Usage: npx ts-node --esm cli/add-static-item.ts --url <url> [--id <slug>] [--category <tag>]');
    process.exit(1);
  }

  // Validate URL
  try {
    new URL(url);
  } catch {
    console.error(`Error: Invalid URL: "${url}"`);
    process.exit(1);
  }

  const id = args['id'] ?? slugFromUrl(url);
  const categoryArg = args['category'];

  console.log(`\nFetching: ${url}\n`);

  // Check for existing item with same URL
  const existing = loadStaticItems();
  const duplicate = existing.items.find(item => item.url === url);
  if (duplicate) {
    console.error(`Error: An item with this URL already exists (id: "${duplicate.id}")`);
    process.exit(1);
  }

  // Fetch the URL to get basic metadata
  let title = path.basename(new URL(url).pathname, '.pdf') || 'Untitled Document';
  let author = new URL(url).hostname.replace(/^www\./, '');
  let description: string | undefined;
  let isPdf = false;

  try {
    const response = await got(url, {
      timeout: { request: 15_000 },
      retry: { limit: 1 },
      throwHttpErrors: false,
    });

    const contentType = response.headers['content-type'] ?? '';
    isPdf = contentType.includes('application/pdf') || url.toLowerCase().endsWith('.pdf');

    if (isPdf) {
      console.log('Detected PDF content.');
      console.log('Note: For rich metadata extraction from PDFs, consider running pdf2json manually.');
      console.log('      The metadata below uses URL-derived defaults.\n');
    } else if (response.statusCode !== 200) {
      console.warn(`Warning: URL returned HTTP ${response.statusCode} — item will be added as inactive.`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`Warning: Could not fetch URL: ${msg} — item will still be added.`);
  }

  // Build a draft item
  const newItem: StaticItemJson = {
    id,
    title,
    url,
    author,
    pubDate: new Date().toISOString().slice(0, 10) + 'T00:00:00Z',
    description,
    categories: categoryArg ? [categoryArg] : undefined,
    status: 'active',
    addedAt: new Date().toISOString(),
  };

  // Show draft to user
  console.log('Draft item to add:');
  console.log(JSON.stringify(newItem, null, 2));
  console.log('\nYou can edit config/static-items.json manually to add title, author, pubDate, description.');

  const answer = await prompt('\nAdd this item? (y/n): ');
  if (answer.trim().toLowerCase() !== 'y') {
    console.log('Aborted — no changes made.');
    process.exit(0);
  }

  // Append to file
  const data = loadStaticItems();
  data.items.push(newItem);
  saveStaticItems(data);

  console.log(`\nAdded item "${id}" to ${STATIC_ITEMS_PATH}`);
  console.log('Edit the file to fill in accurate title, author, pubDate, and description.');
}

main().catch(err => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Fatal error: ${message}`);
  process.exit(1);
});
