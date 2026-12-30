import { RegistryError } from './http.js';
import { getManager } from './install.js';

/**
 * How to start a project. Each framework has an official starter, which knows it best, so
 * Blueprintr runs that one and adds packages afterwards. Chosen by hand; not a ranking.
 *
 *   package   the starter on npm
 *   args      what it gets, from the folder's name and the package manager. It asks no questions.
 *   installs  whether it also installs the packages
 */
const vite = (id, title, about, template) => ({
  id,
  title,
  about,
  group: 'Frontend',
  package: 'create-vite',
  args: (name) => [name, '--template', template, '--no-interactive'],
  installs: false,
});

const STARTERS = [
  {
    id: 'next',
    title: 'Next.js',
    about: 'React, with pages from the server',
    group: 'Full stack',
    package: 'create-next-app',
    args: (name, manager) => [name, '--yes', `--use-${manager}`],
    installs: true,
  },
  {
    id: 'nuxt',
    title: 'Nuxt',
    about: 'Vue, with pages from the server',
    group: 'Full stack',
    package: 'create-nuxt',
    args: (name, manager) => [
      name,
      '--template=minimal',
      `--packageManager=${manager}`,
      '--no-gitInit',
      '--no-install',
    ],
    installs: false,
  },
  {
    // It installs with every manager but pnpm, where it writes a version that it then refuses.
    id: 'sveltekit',
    title: 'SvelteKit',
    about: 'Svelte, with pages from the server',
    group: 'Full stack',
    package: 'sv',
    args: (name) => [
      'create',
      name,
      '--template',
      'minimal',
      '--types',
      'ts',
      '--no-add-ons',
      '--no-install',
    ],
    installs: false,
  },
  {
    id: 'astro',
    title: 'Astro',
    about: 'Pages with little JavaScript',
    group: 'Full stack',
    package: 'create-astro',
    args: (name) => [
      name,
      '--template',
      'minimal',
      '--no-install',
      '--no-git',
      '--skip-houston',
      '--yes',
    ],
    installs: false,
  },
  {
    id: 'react-router',
    title: 'React Router',
    about: 'React with routes, with or without a server',
    group: 'Full stack',
    package: 'create-react-router',
    args: (name, manager) => [
      name,
      '--yes',
      '--no-install',
      '--no-git-init',
      '--package-manager',
      manager,
    ],
    installs: false,
  },
  vite('react', 'React', 'With Vite and TypeScript', 'react-ts'),
  {
    id: 'vue',
    title: 'Vue',
    about: 'With Vite and TypeScript',
    group: 'Frontend',
    package: 'create-vue',
    args: (name) => [name, '--ts'],
    installs: false,
  },
  {
    id: 'angular',
    title: 'Angular',
    about: 'Everything included, for large teams',
    group: 'Frontend',
    package: '@angular/cli',
    args: (name, manager) => ['new', name, '--defaults', '--package-manager', manager],
    installs: true,
  },
  vite('svelte', 'Svelte', 'With Vite and TypeScript', 'svelte-ts'),
  vite('solid', 'Solid', 'With Vite and TypeScript', 'solid-ts'),
  vite('preact', 'Preact', 'With Vite and TypeScript', 'preact-ts'),
  vite('vanilla', 'No framework', 'TypeScript with Vite', 'vanilla-ts'),
  {
    id: 'nest',
    title: 'NestJS',
    about: 'A clear structure for large backends',
    group: 'Backend',
    package: '@nestjs/cli',
    args: (name, manager) => ['new', name, '--package-manager', manager, '--no-interactive'],
    installs: true,
  },
  {
    id: 'hono',
    title: 'Hono',
    about: 'A small API on Node.js',
    group: 'Backend',
    package: 'create-hono',
    args: (name, manager) => [name, '--template', 'nodejs', '--pm', manager, '--install'],
    installs: true,
  },
  {
    id: 'expo',
    title: 'Expo',
    about: 'Phone apps with React Native',
    group: 'Phone',
    package: 'create-expo-app',
    args: (name) => [name, '--yes', '--no-install'],
    installs: false,
  },
];

/** Package names; one that starts with "dev:" is only for development. */
const extra = (id, title, about, ...packages) => ({
  id,
  title,
  about,
  packages: packages.map((name) =>
    name.startsWith('dev:') ? { name: name.slice(4), dev: true } : { name, dev: false },
  ),
});

const EXTRAS = [
  {
    id: 'database',
    title: 'Database',
    choices: [
      extra(
        'drizzle',
        'Drizzle',
        'Close to SQL, with strong types',
        'drizzle-orm',
        'dev:drizzle-kit',
      ),
      extra('kysely', 'Kysely', 'Typed SQL, and no more', 'kysely'),
      extra('typeorm', 'TypeORM', 'Classes as tables', 'typeorm', 'reflect-metadata'),
      extra('mongoose', 'Mongoose', 'Models for MongoDB', 'mongoose'),
    ],
  },
  {
    id: 'driver',
    title: 'Database driver',
    choices: [
      extra('postgres', 'PostgreSQL', 'pg', 'pg', 'dev:@types/pg'),
      extra('mysql', 'MySQL', 'mysql2', 'mysql2'),
      extra('sqlite', 'SQLite', 'better-sqlite3', 'better-sqlite3', 'dev:@types/better-sqlite3'),
      extra('redis', 'Redis', 'redis', 'redis'),
    ],
  },
  {
    id: 'validation',
    title: 'Checking data',
    choices: [
      extra('zod', 'Zod', 'Schemas that give you types', 'zod'),
      extra('valibot', 'Valibot', 'The same idea in small pieces', 'valibot'),
    ],
  },
  {
    id: 'sign-in',
    title: 'Sign-in',
    choices: [
      extra('better-auth', 'Better Auth', 'Accounts in your own database', 'better-auth'),
      extra('jose', 'jose', 'Signed and encrypted tokens', 'jose'),
    ],
  },
  {
    id: 'interface',
    title: 'Interface',
    choices: [
      extra('zustand', 'Zustand', 'One small store, for React', 'zustand'),
      extra('pinia', 'Pinia', 'The store for Vue', 'pinia'),
      extra(
        'react-query',
        'TanStack Query',
        'Data from an API, for React',
        '@tanstack/react-query',
      ),
      extra('gsap', 'GSAP', 'Animation in any framework', 'gsap'),
    ],
  },
  {
    id: 'tools',
    title: 'Tools',
    choices: [
      extra('vitest', 'Vitest', 'Unit tests', 'dev:vitest'),
      extra('playwright', 'Playwright', 'Tests in three browser engines', 'dev:@playwright/test'),
      extra('prettier', 'Prettier', 'Formats code', 'dev:prettier'),
      extra('oxlint', 'oxlint', 'Finds mistakes, very fast', 'dev:oxlint'),
      extra('biome', 'Biome', 'Finds mistakes and formats', 'dev:@biomejs/biome'),
    ],
  },
];

const badRequest = (message, code) => new RegistryError(message, 400, code);

/** A folder's name that is also a valid package name for every starter. */
const PROJECT_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const isProjectName = (name) =>
  typeof name === 'string' && name.length <= 100 && PROJECT_NAME.test(name);

export const listStarters = () =>
  STARTERS.map(({ id, title, about, group }) => ({ id, title, about, group }));

export const listExtras = () => structuredClone(EXTRAS);

/** The packages for the IDs of extras, such as ["drizzle", "zod"]. */
export function packagesForExtras(ids) {
  const all = EXTRAS.flatMap(({ choices }) => choices);
  const packages = ids.flatMap((id) => {
    const choice = all.find((each) => each.id === id);
    if (!choice) {
      throw badRequest(
        `Unknown extra "${String(id).slice(0, 40)}". Available: ${all.map((each) => each.id).join(', ')}.`,
        'UNKNOWN_EXTRA',
      );
    }
    return choice.packages;
  });
  return [...new Map(packages.map((item) => [item.name, { ...item }])).values()];
}

/** How each manager runs a package once, without adding it to a project. */
function runOnce(manager, yarn, name) {
  if (manager === 'pnpm') return ['pnpm', 'dlx', name];
  if (manager === 'bun') return ['bun', 'x', name];
  if (manager === 'yarn' && yarn === 'berry') return ['yarn', 'dlx', name];
  // Yarn 1 has no such command.
  return ['npx', '--yes', name];
}

/** The command that starts a project in a new folder, with the framework's own starter. */
export function getCreatePlan({ starter: starterId, name, manager: managerId, yarn = 'classic' }) {
  const starter = STARTERS.find((each) => each.id === starterId);
  if (!starter) {
    throw badRequest(
      `Unknown starter "${String(starterId).slice(0, 40)}". Available: ${STARTERS.map(({ id }) => id).join(', ')}.`,
      'UNKNOWN_STARTER',
    );
  }
  if (!isProjectName(name)) {
    throw badRequest(
      'Name the project with small letters, digits and dashes, starting with a letter, such as my-app.',
      'INVALID_PROJECT_NAME',
    );
  }
  const manager = getManager('npm', managerId);
  const [command, ...first] = runOnce(manager.id, yarn, `${starter.package}@latest`);
  const args = [...first, ...starter.args(name, manager.id)];
  return {
    starter: starter.id,
    title: starter.title,
    manager: manager.id,
    managerLabel: manager.label,
    command,
    args,
    display: [command, ...args].join(' '),
    installs: starter.installs,
  };
}
