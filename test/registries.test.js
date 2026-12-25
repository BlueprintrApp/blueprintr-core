import assert from 'node:assert/strict';
import test from 'node:test';
import { getEcosystem, listEcosystems } from '../src/ecosystems.js';
import { cabalFields } from '../src/registries/hackage.js';
import { json, mockRegistries, notFound, text } from './helpers.js';

test('every ecosystem describes itself, its search capability and its installers', () => {
  const ecosystems = listEcosystems();
  assert.equal(ecosystems.length, 16);
  assert.equal(new Set(ecosystems.map((entry) => entry.id)).size, 16);
  for (const entry of ecosystems) {
    assert.ok(['keyword', 'exact'].includes(entry.searchMode), entry.id);
    assert.ok(entry.languages.length, entry.id);
    assert.ok(entry.source.startsWith('https://'), entry.id);
    assert.ok(entry.managers.length, entry.id);
    assert.ok(getEcosystem(entry.id).isValidName(entry.nameExample), entry.id);
  }
});

test('unknown ecosystems are a 400 that lists the supported ones', () => {
  assert.throws(() => getEcosystem('swift'), {
    statusCode: 400,
    code: 'UNSUPPORTED_ECOSYSTEM',
    message: /Available: npm, jsr, pypi/,
  });
});

test('names that could reach a URL path or a command line are rejected before any request', async (t) => {
  const calls = mockRegistries(t, []);
  const unsafe = ['../etc/passwd', 'a b', 'x;rm -rf /', '"quoted"', 'name\nnewline', ''];
  for (const { id } of listEcosystems()) {
    const ecosystem = getEcosystem(id);
    for (const name of unsafe) {
      assert.equal(ecosystem.isValidName(name), false, `${id} accepted ${JSON.stringify(name)}`);
      await assert.rejects(ecosystem.getPackage(name), { statusCode: 400 }, id);
    }
  }
  assert.equal(calls.length, 0);
});

test('PyPI: a search is an exact lookup, and an unknown project is an empty result', async (t) => {
  const calls = mockRegistries(t, [
    [
      /\/pypi\/requests\/json$/,
      () =>
        json({
          info: {
            name: 'requests',
            version: '2.34.2',
            summary: 'Python HTTP for Humans.',
            license: '',
            license_expression: 'Apache-2.0',
            project_urls: {
              Source: 'https://github.com/psf/requests',
              Documentation: 'https://requests.readthedocs.io',
            },
            description: '# Requests',
          },
          urls: [{ upload_time_iso_8601: '2026-05-14T19:25:26.443000Z' }],
        }),
    ],
    [/\/pypi\/no-such-project\/json$/, notFound],
  ]);
  const pypi = getEcosystem('pypi');
  const [found] = await pypi.search('Requests');
  assert.deepEqual(
    { name: found.name, version: found.version, description: found.description },
    { name: 'requests', version: '2.34.2', description: 'Python HTTP for Humans.' },
  );
  assert.deepEqual(await pypi.search('no_such.project'), []);
  // PyPI normalizes names: case and runs of '-', '_' and '.' are the same project.
  assert.match(calls[1].url, /\/pypi\/no-such-project\/json$/);
  const item = await pypi.getPackage('requests');
  assert.equal(item.license, 'Apache-2.0');
  assert.equal(item.repository, 'https://github.com/psf/requests');
  assert.equal(item.homepage, 'https://requests.readthedocs.io/');
  assert.equal(item.purl, 'pkg:pypi/requests@2.34.2');
  assert.equal(item.registryUrl, 'https://pypi.org/project/requests/2.34.2/');
});

test('PyPI ignores a pasted license text and falls back to the license classifier', async (t) => {
  mockRegistries(t, [
    [
      /\/pypi\/oldpkg\/json$/,
      () =>
        json({
          info: {
            name: 'oldpkg',
            version: '1.0',
            license:
              'Permission is hereby granted, free of charge, to any person obtaining a copy\nof this software',
            classifiers: ['License :: OSI Approved :: MIT License'],
          },
          urls: [],
        }),
    ],
  ]);
  assert.equal((await getEcosystem('pypi').getPackage('oldpkg')).license, 'MIT License');
});

test('crates.io: search keeps exact names first and details read the version license', async (t) => {
  mockRegistries(t, [
    [
      /crates\.io\/api\/v1\/crates\?q=serde&per_page=3$/,
      () =>
        json({
          crates: [
            { name: 'serde-saphyr', max_stable_version: '3.1.0', description: 'YAML' },
            {
              name: 'serde',
              default_version: '1.0.230',
              description: 'A generic serialization framework',
            },
            { name: 'bad name', max_stable_version: '1.0.0' },
          ],
        }),
    ],
    [
      /crates\.io\/api\/v1\/crates\/serde$/,
      () =>
        json({
          crate: {
            name: 'serde',
            default_version: '1.0.230',
            description: 'A generic serialization framework',
            homepage: 'https://serde.rs',
            repository: 'https://github.com/serde-rs/serde',
          },
          versions: [
            { num: '1.0.230', license: 'MIT OR Apache-2.0', created_at: '2026-12-08T22:29:31Z' },
          ],
          keywords: [{ keyword: 'serde' }],
        }),
    ],
  ]);
  const crates = getEcosystem('crates');
  const results = await crates.search('serde', 3);
  assert.deepEqual(
    results.map((item) => item.name),
    ['serde', 'serde-saphyr'],
  );
  const item = await crates.getPackage('serde');
  assert.equal(item.license, 'MIT OR Apache-2.0');
  assert.equal(item.published, '2026-12-08T22:29:31Z');
  assert.deepEqual(item.keywords, ['serde']);
});

test('Maven Central: coordinates resolve from maven-metadata.xml and the POM, not the index', async (t) => {
  const pom = `<?xml version="1.0"?><project>
    <parent><groupId>com.example</groupId><artifactId>parent</artifactId><url>https://parent.example</url></parent>
    <groupId>com.squareup.okhttp3</groupId><artifactId>okhttp</artifactId><version>5.5.1</version>
    <name>okhttp</name><description>Square’s meticulous HTTP client.</description>
    <url>https://square.github.io/okhttp/</url>
    <licenses><license><name>Apache-2.0</name><url>https://www.apache.org/licenses/LICENSE-2.0.txt</url></license></licenses>
    <developers><developer><name>Square, Inc.</name><url>https://squareup.com</url></developer></developers>
    <scm><url>https://github.com/square/okhttp</url></scm></project>`;
  const calls = mockRegistries(t, [
    [
      /okhttp3\/okhttp\/maven-metadata\.xml$/,
      () =>
        text(
          '<metadata><versioning><latest>5.6.0-alpha1</latest><release>5.5.1</release><versions><version>5.5.1</version></versions></versioning></metadata>',
        ),
    ],
    [
      /okhttp3\/okhttp\/5\.5\.1\/okhttp-5\.5\.1\.pom$/,
      () => text(pom, { headers: { 'last-modified': 'Thu, 22 Oct 2026 02:47:15 GMT' } }),
    ],
  ]);
  const maven = getEcosystem('maven');
  const item = await maven.getPackage('com.squareup.okhttp3:okhttp');
  assert.equal(item.version, '5.5.1');
  assert.equal(item.description, 'Square’s meticulous HTTP client.');
  assert.equal(item.homepage, 'https://square.github.io/okhttp/');
  assert.equal(item.license, 'Apache-2.0');
  assert.equal(item.repository, 'https://github.com/square/okhttp');
  assert.equal(item.maintainers, 1);
  assert.equal(item.published, '2026-10-22T02:47:15.000Z');
  assert.equal(item.purl, 'pkg:maven/com.squareup.okhttp3/okhttp@5.5.1');
  // Exact coordinates never touch the search index.
  const [found] = await maven.search('com.squareup.okhttp3:okhttp');
  assert.equal(found.version, '5.5.1');
  assert.ok(calls.every((call) => call.url.startsWith('https://repo1.maven.org/')));
});

const versionList = (count, release) => () =>
  text(
    `<metadata><versioning><release>${release}</release><versions>${'<version>1.0.0</version>'.repeat(count)}</versions></versioning></metadata>`,
  );

test('Maven Central: a slow search host falls back; established artifacts outrank newer copies', async (t) => {
  const calls = mockRegistries(t, [
    [
      /central\.sonatype\.com\/solrsearch/,
      () => {
        throw new DOMException('timeout', 'TimeoutError');
      },
    ],
    [
      /search\.maven\.org\/solrsearch\/select\?q=a%3Agson/,
      () =>
        json({
          response: {
            // The index's own order: newest upload first, with no version counts.
            docs: [
              { g: 'io.github.copy.gson', a: 'gson', versionCount: 0 },
              { g: 'org.repackager', a: 'gson', versionCount: 0 },
              { g: 'com.google.code.gson', a: 'gson', versionCount: 0, latestVersion: '2.8.0' },
              { g: 'com.slow', a: 'gson', versionCount: 0 },
            ],
          },
        }),
    ],
    [
      /search\.maven\.org\/solrsearch\/select\?q=gson/,
      () =>
        json({
          response: {
            docs: [
              { g: 'com.google.code.gson', a: 'gson-parent' },
              { g: '', a: 'gson' },
            ],
          },
        }),
    ],
    [/maven2\/gson\/gson\/maven-metadata\.xml$/, notFound],
    [/maven2\/io\/github\/copy\/gson\/gson\//, versionList(1, '9.9.9')],
    [/maven2\/org\/repackager\/gson\//, versionList(148, '3.0.0')],
    [/maven2\/com\/google\/code\/gson\/gson\//, versionList(45, '2.13.2')],
    [
      /maven2\/com\/slow\/gson\//,
      () => {
        throw new DOMException('timeout', 'TimeoutError');
      },
    ],
  ]);
  const results = await getEcosystem('maven').search('gson', 10);
  assert.deepEqual(
    results.map((item) => [item.name, item.version]),
    [
      ['com.google.code.gson:gson', '2.13.2'],
      ['org.repackager:gson', '3.0.0'],
      ['io.github.copy.gson:gson', '9.9.9'],
      // No history to rank it by, and never the index's version.
      ['com.slow:gson', ''],
      ['com.google.code.gson:gson-parent', ''],
    ],
  );
  assert.ok(calls.some((call) => call.url.includes('search.maven.org')));
});

test('Maven Central: facts left to a parent POM are inherited, but not another project’s links', async (t) => {
  const single = (version) =>
    text(`<metadata><versioning><release>${version}</release></versioning></metadata>`);
  const parent = (group, artifact, version) =>
    `<parent><groupId>${group}</groupId><artifactId>${artifact}</artifactId><version>${version}</version></parent>`;
  const calls = mockRegistries(t, [
    [/maven-metadata\.xml$/, () => single('2.0.0')],
    // org.example:lib leaves everything but its description to its parents.
    [
      /org\/example\/lib\/2\.0\.0\/lib-2\.0\.0\.pom$/,
      () =>
        text(
          `<project>${parent('org.example', 'lib-parent', '2.0.0')}<description>A library</description></project>`,
        ),
    ],
    [
      /org\/example\/lib-parent\/2\.0\.0\/lib-parent-2\.0\.0\.pom$/,
      () =>
        text(`<project>${parent('org.umbrella', 'umbrella', '7')}
          <url>https://lib.example.org</url>
          <build><plugins><plugin><licenses><license><name>Decoy</name></license></licenses></plugin></plugins></build>
          <scm><connection>scm:git:git://github.com/example/lib.git</connection><url>https://git.example.org/${'${project.artifactId}'}</url></scm>
          <developers><developer><id>one</id></developer><developer><id>two</id></developer></developers>
        </project>`),
    ],
    [
      /org\/umbrella\/umbrella\/7\/umbrella-7\.pom$/,
      () =>
        text(`<project><url>https://umbrella.example.org</url>
          <licenses><license><name>Apache-2.0</name></license></licenses>
          <scm><url>https://github.com/umbrella/parent-pom</url></scm></project>`),
    ],
    // org.other:tool shares only the umbrella parent.
    [
      /org\/other\/tool\/2\.0\.0\/tool-2\.0\.0\.pom$/,
      () =>
        text(
          `<project>${parent('org.umbrella', 'umbrella', '7')}<scm><url>http://github.com/other/tool</url></scm></project>`,
        ),
    ],
    // A parent that cannot be read costs its facts, not the result.
    [
      /org\/orphan\/part\/2\.0\.0\/part-2\.0\.0\.pom$/,
      () => text(`<project>${parent('org.orphan', 'gone', '1')}<name>Part</name></project>`),
    ],
    [/org\/orphan\/gone\//, notFound],
  ]);
  const maven = getEcosystem('maven');
  const pick = ({ license, homepage, repository, maintainers }) => [
    license,
    homepage,
    repository,
    maintainers,
  ];
  assert.deepEqual(pick(await maven.getPackage('org.example:lib')), [
    'Apache-2.0',
    'https://lib.example.org/',
    'https://github.com/example/lib',
    2,
  ]);
  const tool = await maven.getPackage('org.other:tool');
  assert.equal(tool.license, 'Apache-2.0');
  assert.equal(tool.repository, 'https://github.com/other/tool');
  assert.ok(!tool.homepage && !tool.maintainers);
  assert.equal((await maven.getPackage('org.orphan:part')).description, 'Part');
  assert.ok(calls.every((call) => call.url.startsWith('https://repo1.maven.org/maven2/')));
});

test('Maven Central: the newest stable version is offered when the latest release is not one', async (t) => {
  const metadata = (release, ...versions) =>
    text(
      `<metadata><versioning><release>${release}</release><versions>${versions
        .map((version) => `<version>${version}</version>`)
        .join('')}</versions></versioning></metadata>`,
    );
  const latest = {
    // Early releases numbered by date sort above the versions that followed them.
    'collections/lib': ['20040616', '3.2.1', '3.2.2', '20030418.083655', '20040616'],
    'snapshots/lib': ['20050101', '20040616', '20050101'],
    // Listed out of order, with an early release numbered by date.
    'dated/lib': [
      '8.0.0.CR3',
      '20040616',
      '7.4.10.Final',
      '7.4.9.Final',
      '8.0.0.Beta1',
      '8.0.0.CR3',
    ],
    'milestones/lib': ['4.0.0-M8', '3.1.0', '3.2.0', '4.0.0-M7', '4.0.0-M8'],
    'suffixed/lib': ['33.8.0-jre', '33.8.0-android', '33.8.0-jre', '34.0.0-rc1'],
    'calendar/lib': ['20250107', '20240303', '20250107'],
    'unstable/lib': ['1.0.0-alpha-2', '1.0.0-alpha-1', '1.0.0-alpha-2'],
  };
  mockRegistries(t, [
    [
      /maven2\/(\w+\/lib)\/maven-metadata\.xml$/,
      (_url, _init, match) => metadata(...latest[match[1]]),
    ],
    [/\.pom$/, notFound],
  ]);
  const maven = getEcosystem('maven');
  const versions = {};
  for (const path of Object.keys(latest)) {
    const name = path.replace('/', ':');
    versions[name] = (await maven.getPackage(name)).version;
  }
  assert.deepEqual(versions, {
    'collections:lib': '3.2.2',
    'snapshots:lib': '20050101',
    'dated:lib': '7.4.10.Final',
    'milestones:lib': '3.2.0',
    'suffixed:lib': '33.8.0-jre',
    'calendar:lib': '20250107',
    // Nothing stable to offer instead.
    'unstable:lib': '1.0.0-alpha-2',
  });
});

test('Maven Central: a same-named group missing from the index is found in the repository', async (t) => {
  mockRegistries(t, [
    [/solrsearch/, () => json({ response: { docs: [{ g: 'com.example', a: 'junit' }] } })],
    [/maven2\/junit\/junit\/maven-metadata\.xml$/, versionList(30, '4.13.2')],
    [/maven2\/com\/example\/junit\//, versionList(3, '1.0.0')],
  ]);
  const results = await getEcosystem('maven').search('junit', 5);
  assert.deepEqual(
    results.map((item) => `${item.name}@${item.version}`),
    ['junit:junit@4.13.2', 'com.example:junit@1.0.0'],
  );
});

test('Maven Central: ranking reads a bounded number of artifacts and keeps the project’s own', async (t) => {
  const docs = Array.from({ length: 30 }, (_, index) => ({ g: `org.copy${index}`, a: 'okhttp3' }));
  docs.push({ g: 'com.squareup.okhttp', a: 'okhttp3' });
  const calls = mockRegistries(t, [
    [/solrsearch/, () => json({ response: { docs } })],
    [/maven2\/com\/squareup\/okhttp\//, versionList(20, '5.5.1')],
    [/maven2\/org\/copy\d+\//, versionList(50, '1.0.0')],
    [/maven2\/okhttp3\//, notFound],
  ]);
  const [first] = await getEcosystem('maven').search('okhttp3', 5);
  assert.equal(first.name, 'com.squareup.okhttp:okhttp3');
  assert.equal(calls.filter((call) => call.url.includes('repo1.maven.org')).length, 12);
});

test('NuGet: service URLs come from the service index; details read the nuspec', async (t) => {
  const calls = mockRegistries(t, [
    [
      'https://api.nuget.org/v3/index.json',
      () =>
        json({
          resources: [
            { '@id': 'https://search.example/query', '@type': 'SearchQueryService/3.5.0' },
            { '@id': 'https://flat.example/', '@type': 'PackageBaseAddress/3.0.0' },
            { '@id': 'https://registration.example/', '@type': 'RegistrationsBaseUrl/3.6.0' },
          ],
        }),
    ],
    [
      /^https:\/\/search\.example\/query\?q=packageid%3ANewtonsoft\.Json&take=1/,
      () =>
        json({
          data: [
            {
              id: 'Newtonsoft.Json',
              version: '13.0.4',
              description: 'Json.NET',
              tags: ['json'],
              owners: ['a', 'b'],
            },
          ],
        }),
    ],
    [
      /^https:\/\/search\.example\/query\?q=json&take=2/,
      () => json({ data: [{ id: 'Newtonsoft.Json', version: '13.0.4', description: 'Json.NET' }] }),
    ],
    [
      'https://flat.example/newtonsoft.json/13.0.4/newtonsoft.json.nuspec',
      () =>
        text(
          '<package><metadata><license type="expression">MIT</license><projectUrl>https://www.newtonsoft.com/json</projectUrl><repository type="git" url="https://github.com/JamesNK/Newtonsoft.Json" /><description>Json.NET is a popular JSON framework</description></metadata></package>',
        ),
    ],
    [
      'https://registration.example/newtonsoft.json/13.0.4.json',
      () => json({ published: '2025-09-16T08:13:09.313+00:00' }),
    ],
  ]);
  const nuget = getEcosystem('nuget');
  assert.equal((await nuget.search('json', 2))[0].name, 'Newtonsoft.Json');
  const item = await nuget.getPackage('Newtonsoft.Json');
  assert.equal(item.license, 'MIT');
  assert.equal(item.repository, 'https://github.com/JamesNK/Newtonsoft.Json');
  assert.equal(item.description, 'Json.NET is a popular JSON framework');
  assert.equal(item.maintainers, 2);
  assert.equal(item.published, '2025-09-16T08:13:09.313+00:00');
  assert.ok(!calls.some((call) => call.url.includes('azuresearch')));
});

test('Go: module paths are case-encoded for the proxy and searches are exact lookups', async (t) => {
  const calls = mockRegistries(t, [
    [
      'https://proxy.golang.org/github.com/!burnt!sushi/toml/@latest',
      () =>
        json({
          Version: 'v1.5.0',
          Time: '2025-03-14T00:00:00Z',
          Origin: { URL: 'https://github.com/BurntSushi/toml' },
        }),
    ],
    [
      'https://proxy.golang.org/github.com/missing/module/@latest',
      () => new Response('gone', { status: 410 }),
    ],
  ]);
  const go = getEcosystem('go');
  const item = await go.getPackage('github.com/BurntSushi/toml');
  assert.equal(item.version, 'v1.5.0');
  assert.equal(item.repository, 'https://github.com/BurntSushi/toml');
  assert.equal(item.purl, 'pkg:golang/github.com/BurntSushi/toml@v1.5.0');
  assert.deepEqual(await go.search('github.com/missing/module'), []);
  assert.deepEqual(await go.search('json'), []);
  assert.equal(calls.length, 2);
});

test('Packagist: minified release metadata is expanded and the newest stable release wins', async (t) => {
  mockRegistries(t, [
    [
      /packagist\.org\/search\.json\?q=monolog/,
      () =>
        json({
          results: [
            { name: 'symfony/monolog-bundle', description: 'Bundle' },
            { name: 'monolog/monolog', description: 'Logging' },
          ],
        }),
    ],
    [
      'https://repo.packagist.org/p2/monolog/monolog.json',
      () =>
        json({
          packages: {
            'monolog/monolog': [
              {
                name: 'monolog/monolog',
                version: '4.0.0-RC1',
                version_normalized: '4.0.0.0-RC1',
                description: 'Sends your logs',
                license: ['MIT'],
                source: { url: 'https://github.com/Seldaek/monolog.git' },
                time: '2026-12-20T00:00:00+00:00',
              },
              {
                version: '3.14.0',
                version_normalized: '3.14.0.0',
                time: '2026-12-15T21:55:19+00:00',
                homepage: '__unset',
              },
            ],
          },
        }),
    ],
  ]);
  const packagist = getEcosystem('packagist');
  const results = await packagist.search('monolog');
  assert.equal(results[0].name, 'monolog/monolog');
  assert.equal(results[0].version, '');
  const item = await packagist.getPackage('Monolog/Monolog');
  assert.equal(item.version, '3.14.0');
  assert.equal(item.license, 'MIT');
  assert.equal(item.repository, 'https://github.com/Seldaek/monolog');
  assert.equal(item.published, '2026-12-15T21:55:19+00:00');
});

test('RubyGems, Hex and CRAN map their own field names', async (t) => {
  mockRegistries(t, [
    [
      /rubygems\.org\/api\/v1\/search\.json\?query=rails$/,
      () =>
        json([
          { name: 'rails-i18n', version: '8.1.2', info: 'i18n' },
          { name: 'rails', version: '8.1.4.1', info: 'Full-stack web framework' },
        ]),
    ],
    [
      'https://rubygems.org/api/v1/gems/rails.json',
      () =>
        json({
          name: 'rails',
          version: '8.1.4.1',
          info: 'Full-stack',
          licenses: ['MIT'],
          homepage_uri: 'https://rubyonrails.org',
          source_code_uri: 'https://github.com/rails/rails',
          version_created_at: '2026-11-04T02:47:52.512Z',
        }),
    ],
    [
      /hex\.pm\/api\/packages\?search=jason/,
      () =>
        json([
          {
            name: 'jason',
            latest_stable_version: '1.4.5',
            latest_version: '1.5.0-alpha.2',
            meta: { description: 'JSON parser' },
          },
        ]),
    ],
    [
      'https://hex.pm/api/packages/jason',
      () =>
        json({
          name: 'jason',
          latest_stable_version: '1.4.5',
          meta: {
            description: 'JSON parser',
            licenses: ['Apache-2.0'],
            links: { GitHub: 'https://github.com/michalmuskala/jason' },
          },
          owners: [{}],
          releases: [{ version: '1.4.5', inserted_at: '2026-05-05T14:34:53Z' }],
          docs_html_url: 'https://hexdocs.pm/jason/',
        }),
    ],
    [
      /cran\.r-universe\.dev\/api\/search\?q=dplyr/,
      () =>
        json({
          results: [
            {
              Package: 'dplyr',
              Title: 'A Grammar of Data Manipulation',
              Description: 'A fast, consistent tool.',
            },
          ],
        }),
    ],
    [
      'https://cran.r-universe.dev/api/packages/dplyr',
      () =>
        json({
          Package: 'dplyr',
          Version: '1.2.1',
          Title: 'A Grammar',
          Description: 'A fast,\n consistent tool.',
          License: 'MIT + file LICENSE',
          URL: 'https://dplyr.tidyverse.org, https://github.com/tidyverse/dplyr',
          Maintainer: 'Hadley',
          'Date/Publication': '2026-04-03 08:11:40 UTC',
        }),
    ],
  ]);
  assert.equal((await getEcosystem('rubygems').search('rails'))[0].name, 'rails');
  const gem = await getEcosystem('rubygems').getPackage('rails');
  assert.deepEqual([gem.license, gem.repository], ['MIT', 'https://github.com/rails/rails']);
  const [hexResult] = await getEcosystem('hex').search('jason');
  assert.equal(hexResult.version, '1.4.5');
  const hexItem = await getEcosystem('hex').getPackage('jason');
  assert.deepEqual(
    [hexItem.repository, hexItem.maintainers, hexItem.published],
    ['https://github.com/michalmuskala/jason', 1, '2026-05-05T14:34:53Z'],
  );
  const cran = await getEcosystem('cran').getPackage('dplyr');
  assert.equal(cran.description, 'A fast, consistent tool.');
  assert.equal(cran.homepage, 'https://dplyr.tidyverse.org/');
  assert.equal(cran.repository, 'https://github.com/tidyverse/dplyr');
  assert.equal(cran.published, '2026-04-03T08:11:40.000Z');
});

test('pub.dev reads the license from its score tags', async (t) => {
  mockRegistries(t, [
    [
      'https://pub.dev/api/packages/http',
      () =>
        json({
          name: 'http',
          latest: {
            version: '1.7.0',
            published: '2026-12-10T20:47:16Z',
            pubspec: {
              description: 'HTTP requests',
              repository: 'https://github.com/dart-lang/http',
              topics: ['http'],
            },
          },
        }),
    ],
    [
      'https://pub.dev/api/packages/http/score',
      () =>
        json({
          tags: ['sdk:dart', 'license:bsd-3-clause', 'license:fsf-libre', 'license:osi-approved'],
        }),
    ],
  ]);
  const item = await getEcosystem('pub').getPackage('http');
  assert.equal(item.license, 'BSD-3-Clause');
});

test('JSR ranks a bare name by standing, not by scope name or documentation score', async (t) => {
  const item = (scope, name, versionCount, extra) => ({
    scope,
    name,
    latestVersion: '1.0.0',
    score: 100,
    versionCount,
    ...extra,
  });
  mockRegistries(t, [
    [
      /api\.jsr\.io\/packages\?query=csv&limit=100$/,
      () =>
        json({
          items: [
            item('aaa', 'csv', 3),
            item('busy', 'csv', 300),
            item('chosen', 'csv', 5, { whenFeatured: '2024-02-28T09:26:42Z' }),
            item('reserved', 'csv', 0, { latestVersion: null }),
            item('alpha', 'csv', 400, { latestVersion: null }),
            item('other', 'csv-tools', 900),
          ],
        }),
    ],
    // Missing from the listed page, so it is looked up directly.
    ['https://api.jsr.io/scopes/std/packages/csv', () => json(item('std', 'csv', 49))],
    ['https://api.jsr.io/scopes/csv/packages/csv', notFound],
  ]);
  const results = await getEcosystem('jsr').search('csv', 10);
  assert.deepEqual(
    results.map((entry) => entry.name),
    ['@std/csv', '@chosen/csv', '@busy/csv', '@aaa/csv', '@alpha/csv', '@other/csv-tools'],
  );
});

test('JSR reads the license and date of the latest version, and does without them', async (t) => {
  const item = { scope: 'std', latestVersion: '1.0.0', updatedAt: '2026-12-01T00:00:00Z' };
  mockRegistries(t, [
    [
      'https://api.jsr.io/scopes/std/packages/path/versions/1.0.0',
      () => json({ license: 'MIT', createdAt: '2026-11-01T00:00:00Z' }),
    ],
    [/scopes\/std\/packages\/path$/, () => json({ ...item, name: 'path' })],
    [/scopes\/std\/packages\/csv$/, () => json({ ...item, name: 'csv' })],
    [/versions\/1\.0\.0$/, () => new Response('', { status: 500 })],
  ]);
  const jsr = getEcosystem('jsr');
  const path = await jsr.getPackage('@std/path');
  assert.deepEqual([path.license, path.published], ['MIT', '2026-11-01T00:00:00Z']);
  const csv = await jsr.getPackage('@std/csv');
  assert.deepEqual([csv.license, csv.published], ['', '2026-12-01T00:00:00Z']);
});

test('packages that only have pre-releases are found, not reported missing or broken', async (t) => {
  mockRegistries(t, [
    [
      /scopes\/early\/packages\/lib$/,
      () => json({ scope: 'early', name: 'lib', latestVersion: null }),
    ],
    [
      /scopes\/early\/packages\/lib\/versions$/,
      () =>
        json({
          items: [
            { version: '0.1.0-alpha.3', yanked: true },
            { version: '0.1.0-alpha.2', yanked: false },
            { version: '0.1.0-alpha.1', yanked: false },
          ],
        }),
    ],
    [/scopes\/early\/packages\/lib\/versions\/0\.1\.0-alpha\.2$/, () => json({ license: 'MIT' })],
    [
      /scopes\/empty\/packages\/lib$/,
      () => json({ scope: 'empty', name: 'lib', latestVersion: null }),
    ],
    [/scopes\/empty\/packages\/lib\/versions$/, () => json({ items: [] })],
    [
      'https://api.nuget.org/v3/index.json',
      () =>
        json({
          resources: [
            { '@id': 'https://search.example/query', '@type': 'SearchQueryService/3.5.0' },
          ],
        }),
    ],
    [
      /^https:\/\/search\.example\/query\?q=packageid%3AEarly\.Lib&/,
      (url) =>
        json({
          data:
            url.searchParams.get('prerelease') === 'true'
              ? [{ id: 'Early.Lib', version: '1.0.0-preview.2' }]
              : [],
        }),
    ],
    [/^https:\/\/search\.example\/query\?q=packageid%3AMissing&/, () => json({ data: [] })],
  ]);
  const jsr = getEcosystem('jsr');
  const nuget = getEcosystem('nuget');
  assert.equal((await jsr.getPackage('@early/lib')).version, '0.1.0-alpha.2');
  assert.equal((await nuget.getPackage('Early.Lib')).version, '1.0.0-preview.2');
  await assert.rejects(jsr.getPackage('@empty/lib'), { code: 'PACKAGE_NOT_FOUND' });
  await assert.rejects(nuget.getPackage('Missing'), { code: 'PACKAGE_NOT_FOUND' });
});

test('NuGet asks its secondary search host when the primary does not answer', async (t) => {
  let primary = () => {
    throw new DOMException('timeout', 'TimeoutError');
  };
  const calls = mockRegistries(t, [
    [
      'https://api.nuget.org/v3/index.json',
      () =>
        json({
          resources: [
            { '@id': 'https://one.example/query', '@type': 'SearchQueryService' },
            { '@id': 'https://two.example/query', '@type': 'SearchQueryService' },
            // The same hosts again under another version of the service.
            { '@id': 'https://one.example/query', '@type': 'SearchQueryService/3.5.0' },
            { '@id': 'https://two.example/query', '@type': 'SearchQueryService/3.5.0' },
          ],
        }),
    ],
    [/^https:\/\/one\.example\/query/, () => primary()],
    [/^https:\/\/two\.example\/query/, () => json({ data: [{ id: 'Lib', version: '1.0.0' }] })],
  ]);
  const nuget = getEcosystem('nuget');
  const searched = () =>
    calls.splice(0).flatMap(({ url }) => (url.includes('/query') ? [new URL(url).host] : []));
  assert.equal((await nuget.search('lib', 5))[0].name, 'Lib');
  assert.deepEqual(searched(), ['one.example', 'two.example']);
  primary = () => json({ data: [] });
  assert.deepEqual(await nuget.search('lib', 5), []);
  // An empty answer is an answer.
  assert.deepEqual(searched(), ['one.example']);
});

test('NuGet names the license file of a package that has no SPDX expression', async (t) => {
  let license = '<license type="file">LICENSE.md</license>';
  mockRegistries(t, [
    [
      'https://api.nuget.org/v3/index.json',
      () =>
        json({
          resources: [
            { '@id': 'https://search.example/query', '@type': 'SearchQueryService/3.5.0' },
            { '@id': 'https://flat.example/', '@type': 'PackageBaseAddress/3.0.0' },
          ],
        }),
    ],
    [/^https:\/\/search\.example\/query/, () => json({ data: [{ id: 'Lib', version: '1.0.0' }] })],
    [
      'https://flat.example/lib/1.0.0/lib.nuspec',
      () =>
        text(
          `<package><metadata>${license}<licenseUrl>https://aka.ms/deprecateLicenseUrl</licenseUrl></metadata></package>`,
        ),
    ],
  ]);
  const nuget = getEcosystem('nuget');
  assert.equal((await nuget.getPackage('Lib')).license, 'SEE LICENSE IN LICENSE.md');
  license = '<license type="expression">MIT OR Apache-2.0</license>';
  assert.equal((await nuget.getPackage('Lib')).license, 'MIT OR Apache-2.0');
  license = '';
  assert.equal((await nuget.getPackage('Lib')).license, '');
});

test('JSR finds a package by its full name even when the list leaves it out', async (t) => {
  mockRegistries(t, [
    [/api\.jsr\.io\/packages\?query=/, () => json({ items: [] })],
    [
      'https://api.jsr.io/scopes/oak/packages/oak',
      () => json({ scope: 'oak', name: 'oak', latestVersion: '17.2.2' }),
    ],
  ]);
  const results = await getEcosystem('jsr').search('@oak/oak', 5);
  assert.deepEqual(
    results.map((entry) => `${entry.name}@${entry.version}`),
    ['@oak/oak@17.2.2'],
  );
});

test('conda-forge finds a package its capped search leaves out, without its file list', async (t) => {
  let filesRead = 0;
  const encode = (value) => new TextEncoder().encode(value);
  mockRegistries(t, [
    [
      'https://api.anaconda.org/package/conda-forge/numpy',
      () => {
        const metadata = JSON.stringify({
          name: 'numpy',
          summary: 'Array computing',
          license: 'BSD-3-Clause',
          home: 'http://numpy.org/',
          doc_url: 'https://numpy.org/doc/stable/',
          dev_url: 'https://github.com/numpy/numpy',
          latest_version: '2.6.0rc1',
          versions: ['2.5.4', '2.5.5', '2.6.0rc1'],
          releases: [{ version: '2.5.5', files: ['nested'] }],
        });
        // The field name itself is split between two chunks.
        const chunks = [`${metadata.slice(0, -1)}, "fi`, 'les": [{}'];
        let sent = 0;
        return new Response(
          new ReadableStream({
            pull(controller) {
              if (sent >= 500) return controller.close();
              controller.enqueue(encode(chunks[sent] ?? ',{}'));
              sent += 1;
              if (sent > chunks.length) filesRead += 1;
            },
          }),
        );
      },
    ],
    [
      /api\.anaconda\.org\/search\?name=numpy$/,
      () =>
        json([
          { name: 'numpy', owner: 'someone-else', latest_version: '9.9.9' },
          { name: 'numpydoc', owner: 'conda-forge', latest_version: '1.10.0' },
        ]),
    ],
  ]);
  const conda = getEcosystem('conda');
  const found = await conda.search('numpy');
  assert.deepEqual(
    found.map((item) => `${item.name}@${item.version}`),
    ['numpy@2.5.5', 'numpydoc@1.10.0'],
  );
  const item = await conda.getPackage('NumPy');
  assert.deepEqual([item.version, item.repository], ['2.5.5', 'https://github.com/numpy/numpy']);
  // Links are shown only over https, so the documentation stands in for an http homepage.
  assert.equal(item.homepage, 'https://numpy.org/doc/stable/');
  assert.equal(item.purl, 'pkg:conda/numpy@2.5.5?channel=conda-forge');
  assert.ok(filesRead < 20, `read ${filesRead} parts of the file list`);
});

test('conda-forge still answers with the exact package when its search does not', async (t) => {
  mockRegistries(t, [
    [
      'https://api.anaconda.org/package/conda-forge/tzdata',
      () => json({ name: 'tzdata', latest_version: '2026b', versions: ['2025c', '2026b'] }),
    ],
    [/package\/conda-forge\/missing$/, notFound],
    [/api\.anaconda\.org\/search/, () => new Response('', { status: 503 })],
  ]);
  const conda = getEcosystem('conda');
  // A trailing letter is a full release, not a beta.
  assert.deepEqual(
    (await conda.search('tzdata')).map((item) => `${item.name}@${item.version}`),
    ['tzdata@2026b'],
  );
  await assert.rejects(conda.search('missing'), { code: 'REGISTRY_HTTP_ERROR' });
  await assert.rejects(conda.getPackage('missing'), { code: 'PACKAGE_NOT_FOUND' });
});

test('Clojars never offers a snapshot or alpha as the version to install', async (t) => {
  mockRegistries(t, [
    [
      /clojars\.org\/search\?q=reagent/,
      () =>
        json({
          results: [
            { group_name: 'reagent', jar_name: 'reagent', version: '2.1.0-SNAPSHOT' },
            { group_name: 'reagent-utils', jar_name: 'reagent-utils', version: '0.3.8' },
          ],
        }),
    ],
    [
      'https://clojars.org/api/artifacts/reagent/reagent',
      () =>
        json({
          group_name: 'reagent',
          jar_name: 'reagent',
          latest_version: '2.1.0-SNAPSHOT',
          latest_release: '2.1.0-rc1',
          recent_versions: [{ version: '2.1.0-rc1' }, { version: '2.0.1' }, { version: '2.0.0' }],
        }),
    ],
  ]);
  const clojars = getEcosystem('clojars');
  assert.deepEqual(
    (await clojars.search('reagent')).map((item) => item.version),
    ['', '0.3.8'],
  );
  assert.equal((await clojars.getPackage('reagent')).version, '2.0.1');
});

test('CPAN searches latest authorized releases and resolves a module to its distribution', async (t) => {
  const calls = mockRegistries(t, [
    [
      'https://fastapi.metacpan.org/v1/release/_search',
      (_url, init) => {
        const body = JSON.parse(init.body);
        assert.equal(init.method, 'POST');
        assert.equal(body.size, 2);
        assert.deepEqual(body.query.bool.should[0].term, { 'distribution.lowercase': 'http-tiny' });
        return json({
          hits: {
            hits: [
              {
                _source: {
                  distribution: 'HTTP-Tiny',
                  version: '0.088',
                  abstract: 'A small HTTP client',
                  main_module: 'HTTP::Tiny',
                },
              },
            ],
          },
        });
      },
    ],
    [
      'https://fastapi.metacpan.org/v1/module/HTTP::Tiny',
      () =>
        json({
          distribution: 'HTTP-Tiny',
          version: '0.088',
          abstract: 'A small, simple, correct HTTP/1.1 client',
        }),
    ],
    [
      'https://fastapi.metacpan.org/v1/release/HTTP-Tiny',
      () =>
        json({
          version: '0.088',
          license: ['perl_5'],
          date: '2026-01-02T03:04:05',
          resources: { repository: { web: 'https://github.com/chansen/p5-http-tiny' } },
        }),
    ],
  ]);
  const cpan = getEcosystem('cpan');
  assert.equal((await cpan.search('HTTP::Tiny', 2))[0].name, 'HTTP::Tiny');
  // A distribution name is accepted for its main module.
  const item = await cpan.getPackage('HTTP-Tiny');
  assert.equal(item.name, 'HTTP::Tiny');
  assert.equal(item.published, '2026-01-02T03:04:05.000Z');
  assert.equal(item.repository, 'https://github.com/chansen/p5-http-tiny');
  assert.equal(calls.length, 3);
});

test('Clojars qualifies bare names and Hackage reads the preferred release .cabal file', async (t) => {
  mockRegistries(t, [
    [
      'https://clojars.org/api/artifacts/ring/ring',
      () =>
        json({
          group_name: 'ring',
          jar_name: 'ring',
          latest_release: '1.15.6',
          description: 'Ring',
          licenses: [{ name: 'MIT' }],
          scm: { url: 'https://github.com/ring-clojure/ring' },
        }),
    ],
    [
      'https://hackage.haskell.org/package/aeson/preferred',
      () =>
        json({
          'normal-version': ['2.2.3.0', '2.10.0.0', '2.3.3.0'],
          'deprecated-version': ['3.0'],
        }),
    ],
    [
      'https://hackage.haskell.org/package/aeson-2.10.0.0/aeson.cabal',
      () =>
        text(
          'cabal-version: 2.2\nname:               aeson\nversion: 2.10.0.0\nlicense:            BSD-3-Clause\nsynopsis:           Fast JSON parsing\n  and encoding\nhomepage: https://github.com/haskell/aeson\ncategory:           Text, Web, JSON\n\nsource-repository head\n  type:     git\n  location: https://github.com/haskell/aeson.git\n\nlibrary\n  build-depends: base\n',
        ),
    ],
    [
      'https://hackage.haskell.org/package/aeson-2.10.0.0/upload-time',
      () => text('2026-11-23T21:23:23Z'),
    ],
  ]);
  const ring = await getEcosystem('clojars').getPackage('ring');
  assert.equal(ring.name, 'ring/ring');
  assert.equal(
    ring.purl,
    'pkg:maven/ring/ring@1.15.6?repository_url=https:%2F%2Frepo.clojars.org%2F',
  );
  const aeson = await getEcosystem('hackage').getPackage('aeson');
  // Versions compare numerically: 2.10 is newer than 2.3.
  assert.equal(aeson.version, '2.10.0.0');
  assert.equal(aeson.description, 'Fast JSON parsing and encoding');
  assert.equal(aeson.repository, 'https://github.com/haskell/aeson');
  assert.deepEqual(aeson.keywords, ['Text', 'Web', 'JSON']);
});

test('cabal parsing ignores fields inside sections', () => {
  const fields = cabalFields('name: demo\nlibrary\n  name: not-this\n  exposed-modules: Demo\n');
  assert.equal(fields.name, 'demo');
  assert.equal(fields['exposed-modules'], undefined);
});

test('upstream identities that are unsafe are dropped from search and rejected in details', async (t) => {
  mockRegistries(t, [
    [
      /rubygems\.org\/api\/v1\/search\.json/,
      () =>
        json([
          { name: 'ok', version: '1.0.0' },
          { name: 'evil; rm', version: '1.0.0' },
          { name: 'quoted', version: '1.0"' },
        ]),
    ],
    [
      'https://rubygems.org/api/v1/gems/ok.json',
      () => json({ name: 'ok', version: '1.0 && echo' }),
    ],
  ]);
  const rubygems = getEcosystem('rubygems');
  assert.deepEqual(
    (await rubygems.search('x')).map((item) => item.name),
    ['ok'],
  );
  await assert.rejects(rubygems.getPackage('ok'), {
    code: 'REGISTRY_INVALID_RESPONSE',
    statusCode: 502,
  });
});

test('registry failures keep each registry name and host in the public message', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('fetch failed');
  });
  await assert.rejects(getEcosystem('crates').search('serde'), {
    code: 'REGISTRY_UNREACHABLE',
    statusCode: 502,
    message: 'Unable to reach crates.io. Check outbound HTTPS access to crates.io.',
  });
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }));
  await assert.rejects(getEcosystem('hex').getPackage('jason'), {
    code: 'REGISTRY_RATE_LIMITED',
    statusCode: 503,
    message: /^Hex is limiting requests/,
  });
});

test('every request identifies Blueprintr with a User-Agent', async (t) => {
  const calls = mockRegistries(t, [[/crates\.io/, () => json({ crates: [] })]]);
  await getEcosystem('crates').search('serde');
  assert.match(
    calls[0].init.headers['user-agent'],
    /^blueprintr-core \(\+https:\/\/github\.com\/BlueprintrApp/,
  );
});
