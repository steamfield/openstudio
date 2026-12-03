// @vitest-environment node
/** Which docs/*.md files become pages, read from a real directory on disk. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuplicatePageError, UnknownSectionError } from './docs';
import { InvalidRepoDocError, publishedRepoDocs, repoPages } from './repo-docs';

let docsDir: string;

beforeEach(() => {
  docsDir = mkdtempSync(join(tmpdir(), 'repo-docs-'));
});

afterEach(() => {
  rmSync(docsDir, { recursive: true, force: true });
});

const write = (file: string, source: string) => writeFileSync(join(docsDir, file), source);

describe('publishedRepoDocs', () => {
  it('publishes a file whose frontmatter has a section, under <section>/<file name>', () => {
    write('introduction.md', '---\ntitle: Introduction\nsection: get-started\n---\n\n# Hi\n');
    expect(publishedRepoDocs(docsDir)).toEqual(
      new Map([['introduction.md', 'get-started/introduction']]),
    );
  });

  it('uses the frontmatter slug in place of the file name', () => {
    write('format-reference.md', "---\nsection: project-format\nslug: 'project-file'\n---\n");
    expect(publishedRepoDocs(docsDir).get('format-reference.md')).toBe(
      'project-format/project-file',
    );
  });

  it('reads frontmatter as YAML, so a trailing comment is not part of the section', () => {
    write('introduction.md', '---\nsection: get-started # guide\n---\n');
    expect(publishedRepoDocs(docsDir).get('introduction.md')).toBe('get-started/introduction');
  });

  it('throws naming the file when the section is not in docsAreas', () => {
    write('blog.md', '---\nsection: blog\n---\n');
    expect(() => publishedRepoDocs(docsDir)).toThrow(UnknownSectionError);
    expect(() => publishedRepoDocs(docsDir)).toThrow(/docs\/blog\.md has section "blog"/);
  });

  it('throws naming the file when the slug is not lowercase letters, digits and hyphens', () => {
    write('format-reference.md', '---\nsection: project-format\nslug: Project File\n---\n');
    expect(() => publishedRepoDocs(docsDir)).toThrow(InvalidRepoDocError);
    expect(() => publishedRepoDocs(docsDir)).toThrow(/docs\/format-reference\.md has slug/);
  });

  it('throws naming both files when two resolve to the same page id', () => {
    write('project-file.md', '---\nsection: project-format\n---\n');
    write('format-reference.md', '---\nsection: project-format\nslug: project-file\n---\n');
    expect(() => publishedRepoDocs(docsDir)).toThrow(DuplicatePageError);
    expect(() => publishedRepoDocs(docsDir)).toThrow(
      /docs\/format-reference\.md and docs\/project-file\.md .*"project-format\/project-file"/,
    );
  });

  it('publishes a file one folder down under its frontmatter section, keyed by its docs-relative path', () => {
    mkdirSync(join(docsDir, 'reference'));
    write(
      'reference/project-file.md',
      '---\ntitle: Project file\nsection: project-format\n---\n\n# Project file\n',
    );
    write('format-reference.md', '---\nsection: project-format\nslug: overview\n---\n');
    expect(publishedRepoDocs(docsDir)).toEqual(
      new Map([
        ['format-reference.md', 'project-format/overview'],
        ['reference/project-file.md', 'project-format/project-file'],
      ]),
    );
  });

  it('reads no deeper than one folder down', () => {
    mkdirSync(join(docsDir, 'reference/old'), { recursive: true });
    write('reference/old/project-file.md', '---\nsection: project-format\n---\n');
    expect(publishedRepoDocs(docsDir)).toEqual(new Map());
  });

  it('throws naming both files when a file in a folder and one at the top share a page id', () => {
    mkdirSync(join(docsDir, 'reference'));
    write('reference/highlight.md', '---\nsection: operations\n---\n');
    write('highlight.md', '---\nsection: operations\n---\n');
    expect(() => publishedRepoDocs(docsDir)).toThrow(DuplicatePageError);
    expect(() => publishedRepoDocs(docsDir)).toThrow(
      /docs\/highlight\.md and docs\/reference\/highlight\.md .*"operations\/highlight"/,
    );
  });

  it('leaves out files without frontmatter or without a section in it', () => {
    write('architecture.md', '# Architecture\n\nsection: not frontmatter\n');
    write('codebase-map.md', '---\ntitle: Codebase map\n---\n\n# Map\n');
    write('notes.txt', '---\nsection: get-started\n---\n');
    mkdirSync(join(docsDir, 'evidence'));
    expect(publishedRepoDocs(docsDir)).toEqual(new Map());
  });
});

describe('repoPages', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads the repository's docs folder once and serves that snapshot after", () => {
    const repo = mkdtempSync(join(tmpdir(), 'repo-root-'));
    try {
      mkdirSync(join(repo, 'docs'));
      writeFileSync(
        join(repo, 'docs/server.md'),
        '---\nsection: local-mode\nslug: folder-server\n---\n',
      );
      vi.stubEnv('OPENSTUDIO_REPO_ROOT', repo);
      const first = repoPages();
      expect(first).toEqual(new Map([['server.md', 'local-mode/folder-server']]));
      writeFileSync(join(repo, 'docs/later.md'), '---\nsection: local-mode\n---\n');
      expect(repoPages()).toBe(first);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
