import { dirname, relative, resolve, sep } from 'node:path';
import { After, Given, Then, When, type DataTable } from '@cucumber/cucumber';
import { expect } from 'expect';

import { projectFixture, removeProjects } from './support/architecture/fixtures.ts';
import { readGraph, type SourceGraph } from './support/architecture/graph.ts';
import { architectureChecks } from './support/architecture/rules.ts';

type ImportCase = [source: string, targets: Array<string>];

function imports(cases: Array<ImportCase>, typeOnly = false): Record<string, string> {
  return Object.fromEntries(
    cases.map(([source, targets]) => {
      const declarations = targets.map((target) => {
        const specifier = target.startsWith('src/')
          ? `./${relative(dirname(source), target).split(sep).join('/')}`
          : target;

        return `import ${typeOnly ? 'type { Port } from ' : ''}${JSON.stringify(specifier)};`;
      });

      return [source, declarations.join('\n')];
    }),
  );
}

type SyntaxCase = [code: string, target: string, runtime: boolean];

type Project = {
  config: string;
  graph: SourceGraph;
  checks: ReturnType<typeof architectureChecks>;
  violations: Array<string>;
  forbidden: Array<ImportCase>;
  syntax: Array<SyntaxCase>;
  scanError: Error;
};

After({ tags: '@architecture' }, removeProjects);

Given("the application's TypeScript project", function (this: Project) {
  this.config = resolve('tsconfig.json');
});

When('the dependency graph is checked', function (this: Project) {
  this.graph = readGraph(this.config);
  this.checks = architectureChecks(this.graph);
  this.violations = this.checks.flatMap((check) => check.violations);
});

Then('all of these rules pass and none are omitted:', function (this: Project, rules: DataTable) {
  expect(this.checks).toEqual(rules.raw().map(([name]) => ({ name, violations: [] })));
});

Given(
  'a project with forbidden layer, implementation and private domain imports',
  function (this: Project) {
    const layers = [
      'domain/orders',
      'storage',
      'pi',
      'channel',
      'browser',
      'providers/openai',
      'server',
      'desktop',
      'cli',
      'ui',
    ];
    const targets = (names: Array<string>) => names.map((name) => `src/${name}/index.ts`);
    const hostPackages = [
      'better-sqlite3',
      'hono',
      '@napi-rs/keyring',
      '@playwright/mcp',
      'playwright',
      'playwright-core',
    ];
    const cases: Array<ImportCase> = [
      [
        'src/shared/consumer.ts',
        [...targets(layers), 'node:crypto', 'fs/promises', 'electron/common', ...hostPackages],
      ],
      [
        'src/ui/consumer.tsx',
        [
          ...targets(layers.filter((name) => name !== 'ui')),
          'node:path',
          'fs',
          'electron',
          ...hostPackages,
        ],
      ],
      [
        'src/domain/orders/consumer.ts',
        [
          ...targets(layers.filter((name) => name !== 'domain/orders')),
          'src/domain/inventory/private.ts',
          'src/domain/inventory/nested/index.ts',
          'fs',
          'node:fs/promises',
          'child_process',
          'node:process',
          'http',
          'node:https',
          'node:net',
          'node:sqlite',
          'better-sqlite3',
          '@napi-rs/keyring',
          'drizzle-orm/sqlite-core',
          'hono',
          '@hono/node-server',
          'react',
          'electron',
          'proper-lockfile',
          '@playwright/mcp',
          'playwright',
          'playwright-core',
        ],
      ],
      ...['storage', 'pi', 'channel', 'browser', 'providers/openai'].map((layer): ImportCase => [
        `src/${layer}/consumer.ts`,
        targets(['server', 'desktop', 'cli', 'ui']),
      ]),
      ['src/server/browserRuntime.ts', ['src/domain/sessions/types.ts']],
      [
        'src/server/api/consumer.ts',
        [
          'src/domain/browser/types.ts',
          ...targets(['storage', 'pi', 'browser', 'providers/openai']),
          'node:fs',
          'fs/promises',
          'better-sqlite3',
          'drizzle-orm',
          '@napi-rs/keyring',
          '@playwright/mcp',
          'playwright',
          'playwright-core',
        ],
      ],
    ];
    const privateCalls: Array<ImportCase> = [
      ['src/server/api/private.ts', ['src/domain/orders/private.ts']],
      ['src/storage/private.ts', ['src/domain/orders/private.ts']],
    ];
    this.config = projectFixture({ ...imports(cases, true), ...imports(privateCalls) });
    this.forbidden = [...cases, ...privateCalls];
  },
);

Then('each forbidden dependency is reported exactly once', function (this: Project) {
  const actual = this.violations;
  const expected = this.forbidden.flatMap(([source, dependencies]) =>
    dependencies.map((target) => expect.stringContaining(`${source} -> ${target}`)),
  );

  expect(actual).toHaveLength(expected.length);
  expect(actual).toEqual(expect.arrayContaining(expected));
});

Given(
  'a project using public ports, business helpers and composition roots',
  function (this: Project) {
    const cases: Array<ImportCase> = [
      ['src/shared/consumer.ts', ['src/shared/types.ts']],
      ['src/ui/consumer.tsx', ['src/ui/index.ts', 'src/shared/types.ts', 'react']],
      [
        'src/domain/orders/consumer.ts',
        [
          'src/domain/orders/private.ts',
          'src/domain/inventory/index.ts',
          'src/shared/types.ts',
          'node:crypto',
          'crypto',
          'ajv',
          'croner',
          'node:path',
        ],
      ],
      ['src/storage/consumer.ts', ['src/domain/orders/index.ts', 'src/channel/index.ts']],
      ['src/pi/consumer.ts', ['src/domain/sessions/index.ts', 'src/storage/index.ts']],
      ['src/channel/consumer.ts', ['src/domain/orders/index.ts', 'src/pi/index.ts']],
      [
        'src/browser/consumer.ts',
        [
          'src/domain/orders/index.ts',
          'src/pi/index.ts',
          '@playwright/mcp',
          'playwright',
          'node:net',
        ],
      ],
      ['src/providers/openai/consumer.ts', ['src/domain/orders/index.ts', 'src/shared/types.ts']],
      ['src/server/api/frameworks.ts', ['src/domain/sessions/index.ts', 'hono', 'ws', 'ajv']],
      [
        'src/server/composition.ts',
        [
          'src/domain/orders/index.ts',
          'src/channel/index.ts',
          'src/pi/index.ts',
          'src/browser/index.ts',
          'src/providers/openai/index.ts',
          'src/storage/index.ts',
          'src/shared/types.ts',
          'node:fs',
          'better-sqlite3',
        ],
      ],
      [
        'src/desktop/composition.ts',
        [
          'src/server/index.ts',
          'src/cli/index.ts',
          'src/domain/orders/index.ts',
          'src/shared/types.ts',
          'electron',
        ],
      ],
    ];
    this.config = projectFixture({
      ...imports(cases),
      ...imports(
        [
          ['src/server/browserRuntime.ts', ['src/domain/sessions/index.ts']],
          ['src/server/api/browser.ts', ['src/domain/browser/index.ts']],
        ],
        true,
      ),
      'src/cli/consumer.ts': "void import('../server/index.js');",
    });
  },
);

Then('no dependency violations are reported', function (this: Project) {
  expect(this.violations).toEqual([]);
});

Given(
  'imports and re-exports using aliases, extensions and directory indexes',
  function (this: Project) {
    this.syntax = [
      ["import '../server/index.ts';", 'src/server/index.ts', true],
      ["import value from '../server/index.js';", 'src/server/index.ts', true],
      ["import * as server from '../server';", 'src/server/index.ts', true],
      ["import type { Port } from '@app/server';", 'src/server/index.ts', false],
      ["import { type Port } from '../server';", 'src/server/index.ts', false],
      ["import { type Port, value } from '../server';", 'src/server/index.ts', true],
      ["export * from '../server/index.js';", 'src/server/index.ts', true],
      ["export type * from '../server';", 'src/server/index.ts', false],
      ["export { type Port } from '../server';", 'src/server/index.ts', false],
      ["export { type Port, value } from '../server';", 'src/server/index.ts', true],
      ["export * as server from '../server';", 'src/server/index.ts', true],
      ["type T = import('@app/server/index.js').Port;", 'src/server/index.ts', false],
      ["type T = typeof import('../server');", 'src/server/index.ts', false],
      ["void import('../server/view.tsx');", 'src/server/view.tsx', true],
      ['void import(`../server`);', 'src/server/index.ts', true],
      ["const value = require('../server');", 'src/server/index.ts', true],
      ["import value = require('../server');", 'src/server/index.ts', true],
      ["import type Port = require('../server');", 'src/server/index.ts', false],
    ];
    const files = Object.fromEntries(
      this.syntax.map(([code], index) => [`src/ui/syntax${index}.tsx`, code]),
    );
    this.config = projectFixture(
      {
        ...files,
        'src/domain/orders/consumer.ts':
          "export type { Port } from '@app/domain/inventory/private.js';",
        'src/ui/ignored.ts': 'const path = "../server"; void import(path); // import "missing"',
        'src/ui/styles.ts': "import './styles.css';",
        'src/ui/styles.css': 'body {}',
      },
      { paths: { '@app/*': ['src/*'] } },
    );
  },
);

Then('the scanner distinguishes runtime edges from type-only edges', function (this: Project) {
  const { graph, syntax } = this;
  const syntaxEdges = graph.edges.filter((edge) => edge.source.includes('/syntax'));

  expect(syntaxEdges).toHaveLength(syntax.length);
  expect(syntaxEdges).toEqual(
    expect.arrayContaining(
      syntax.map(([, target, runtime], index) => ({
        source: `src/ui/syntax${index}.tsx`,
        target,
        runtime,
      })),
    ),
  );
  expect(graph.edges.some((edge) => edge.source.endsWith('/ignored.ts'))).toBe(false);
});

Then(
  'it reports the forbidden imports including the private domain alias',
  function (this: Project) {
    const { syntax } = this;
    expect(this.violations).toHaveLength(syntax.length + 1);
    const domainCheck = this.checks.find(
      (check) => check.name === 'domain consumers use public root index.ts exports',
    );

    expect(domainCheck?.violations).toEqual([
      expect.stringContaining('src/domain/orders/consumer.ts -> src/domain/inventory/private.ts'),
    ]);
  },
);

Given(
  'a local import of {string} that cannot resolve',
  function (this: Project, specifier: string) {
    this.config = projectFixture(
      {
        'src/ui/broken.ts': `import '${specifier}';`,
        'src/ui/empty/note.txt': 'Not a module.',
      },
      { paths: { '@app/*': ['src/*'] } },
    );
  },
);

Given('a project without source files', function (this: Project) {
  this.config = projectFixture({}, { defaults: false });
});

When('the scanner tries to build the graph', function (this: Project) {
  try {
    readGraph(this.config);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    this.scanError = error;
    return;
  }
  throw new Error('The scanner accepted an invalid project');
});

Then(
  'it identifies the missing module {string} in the importing file',
  function (this: Project, specifier: string) {
    expect(this.scanError.message).toContain(
      `src/ui/broken.ts -> ${specifier} (unresolved local module)`,
    );
  },
);

Then('it reports that no source files were found', function (this: Project) {
  expect(this.scanError.message).toMatch(/No (inputs|source)/);
});

Given('a three-file runtime cycle and a self-import', function (this: Project) {
  this.config = projectFixture({
    'tsconfig.json': JSON.stringify({
      compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler' },
      include: ['src/ui/a.ts', 'src/ui/self.ts'],
    }),
    'src/ui/a.ts': "export { value, type Port } from './b.js';",
    'src/ui/b.ts': "void import('./c');",
    'src/ui/c.ts': "const a = require('./a');",
    'src/ui/self.ts': "import './self';",
  });
});

Then('both runtime cycles are reported with their paths', function (this: Project) {
  expect(this.violations).toEqual([
    'runtime file cycles: src/ui/a.ts -> src/ui/b.ts -> src/ui/c.ts -> src/ui/a.ts',
    'runtime file cycles: src/ui/self.ts -> src/ui/self.ts',
  ]);
});

Given('cycles containing at least one type-only edge', function (this: Project) {
  this.config = projectFixture({
    'src/ui/a.ts': "import type { Port } from './b'; export type T = import('./b').Port;",
    'src/ui/b.ts': "export { type T } from './a'; export interface Port {}",
    'src/ui/c.ts': "export * from './d';",
    'src/ui/d.ts': "export type * from './c';",
    'src/ui/e.ts': "import { type Port } from './f';",
    'src/ui/f.ts': "import type T = require('./e'); export interface Port {}",
  });
});
