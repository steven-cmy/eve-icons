import {
  BADGE_CATALOG,
  BADGE_POSITION,
  DEFAULT_BADGE_SET,
  BADGE_SETS,
  DEFAULT_STYLE,
  BASE_STYLE,
  sizesFor,
  STYLES,
  VARIANTS,
} from './layout.ts';

const REPO = 'https://github.com/steven-cmy/eve-icons';
const MAX_ENTRIES = 16;
const CACHE = 'public, max-age=604800, stale-while-revalidate=86400';

const errorResponse = (description: string) => ({
  description,
  content: { 'text/plain': { schema: { type: 'string' } } },
});

const png = (description: string) => ({
  description,
  headers: { 'Cache-Control': { schema: { type: 'string', example: CACHE } }, ETag: { schema: { type: 'string' } } },
  content: { 'image/png': { schema: { type: 'string', format: 'binary' } } },
});

const json = (description: string, schema: object) => ({
  description,
  content: { 'application/json': { schema } },
});

const typeId = { name: 'typeId', in: 'path', required: true, schema: { type: 'integer', minimum: 1 }, description: 'EVE type ID' };
const sizeParameter = (sizes: readonly number[]) => ({
  name: 'size',
  in: 'path',
  required: true,
  schema: { type: 'integer', enum: [...sizes] },
  description: 'Pixel size. Source icons are 64 px; other sizes are resampled.',
});
const style = {
  name: 'style',
  in: 'path',
  required: true,
  schema: { type: 'string', enum: [...STYLES] },
  description: `Icon style. Leave the segment out for \`${DEFAULT_STYLE}\`.`,
};
const variant = {
  name: 'variant',
  in: 'path',
  required: true,
  schema: { type: 'string', enum: VARIANTS.filter((name) => name !== 'icon') },
  description: 'Draw the item as a blueprint original (bpo) or copy (bpc).',
};

const customParameters = [
  {
    name: 'overlays',
    in: 'query',
    required: false,
    schema: { type: 'string' },
    description: `Only on the \`${BASE_STYLE}\` style. Comma separated (max ${MAX_ENTRIES}): badge families (meta, module, clone) or single badge names. Draws badges that belong to the item; \`none\` draws nothing.`,
    example: 'meta,module',
  },
  {
    name: 'add',
    in: 'query',
    required: false,
    schema: { type: 'array', items: { type: 'string', enum: Object.keys(BADGE_CATALOG) }, maxItems: MAX_ENTRIES },
    style: 'form',
    explode: false,
    description: `Only on the \`${BASE_STYLE}\` style. Comma separated badge names drawn on the item whatever it is, in the given order (later badges cover earlier ones in the same corner).`,
    example: 'meta-faction,clone-omega',
  },
  {
    name: 'badges',
    in: 'query',
    required: false,
    schema: { type: 'string', enum: [...BADGE_SETS], default: DEFAULT_BADGE_SET },
    description: 'Badge artwork used for custom badges.',
  },
];

const iconResponses = {
  '200': png('The icon'),
  '304': { description: 'Not modified: If-None-Match matched the ETag.' },
  '400': errorResponse('Unsupported size, unknown badge, or overlays/add used on a style other than clean. The message lists valid values.'),
  '404': errorResponse('No such type, no icon, or the variant does not exist for this type.'),
  '503': errorResponse('Blueprint artwork is not in storage yet.'),
};

const iconOperation = (summary: string, parameters: object[], custom: boolean) => ({
  get: {
    summary,
    parameters: custom ? [...parameters, ...customParameters] : parameters,
    responses: iconResponses,
  },
});

/** Machine-readable description of the service, built from the constants the Worker itself uses. */
export function buildOpenApi(origin: string, maxSize?: string | number | null): object {
  const sizes = sizesFor(maxSize);
  const size = sizeParameter(sizes);
  return {
    openapi: '3.0.3',
    info: {
      title: 'EVE icon service',
      version: '1',
      description:
        'EVE Online item icons by type ID. ' +
        `Styles: ${STYLES.join(', ')} (default ${DEFAULT_STYLE}). Sizes: ${sizes.join(', ')}. ` +
        `Custom badge combinations (overlays, add) work on the ${BASE_STYLE} style only. ` +
        'Errors are one line of plain text with the HTTP status. ' +
        "Icons are CCP's assets used under the EVE Online Developer License Agreement: non-commercial use only. " +
        'EVE Online and the EVE logo are registered trademarks of CCP hf.',
      license: { name: 'MIT (code)', url: `${REPO}/blob/main/LICENSE` },
    },
    externalDocs: { description: 'Full specification', url: `${REPO}/blob/main/docs/SPEC.md` },
    servers: [{ url: origin }],
    paths: {
      '/{typeId}_{size}.png': iconOperation(`Icon in the default style (${DEFAULT_STYLE})`, [typeId, size], false),
      '/{typeId}_{size}_{variant}.png': iconOperation('Default style, drawn as a blueprint original or copy', [typeId, size, variant], false),
      '/{style}/{typeId}_{size}.png': iconOperation('Icon in a chosen style. Query parameters apply to clean only.', [style, typeId, size], true),
      '/{style}/{typeId}_{size}_{variant}.png': iconOperation(
        'Chosen style, drawn as a blueprint original or copy. Query parameters apply to clean only.',
        [style, typeId, size, variant],
        true,
      ),
      '/badges/{badge}_{size}.png': {
        get: {
          summary: 'A badge on its own: transparent 64x64 canvas with the badge in its corner, resized to the size',
          parameters: [
            { name: 'badge', in: 'path', required: true, schema: { type: 'string', enum: Object.keys(BADGE_CATALOG) } },
            size,
            customParameters[2],
            {
              name: 'crop',
              in: 'query',
              required: false,
              schema: { type: 'boolean', default: false },
              allowEmptyValue: true,
              description: 'Return only the badge artwork (16x16 at size 64, scaled with the size) instead of the whole transparent canvas.',
            },
          ],
          responses: {
            '200': png('The badge'),
            '400': errorResponse('Unsupported size, badge set or crop value.'),
            '404': errorResponse('Unknown badge name.'),
          },
        },
      },
      '/types/{typeId}.json': {
        get: {
          summary: 'What kind of item a type is and which badges it has',
          parameters: [typeId],
          responses: {
            '200': json('Type information', {
              type: 'object',
              properties: {
                typeId: { type: 'integer' },
                kind: { type: 'string', nullable: true, enum: ['bp', 're', 'rl', null], description: 'bp blueprint, re reaction formula, rl relic' },
                blueprintCopy: { type: 'boolean' },
                badges: { type: 'array', items: { type: 'string' } },
              },
            }),
            '404': errorResponse('Unknown type'),
          },
        },
      },
      '/badges.json': {
        get: {
          summary: 'Badge names usable in add and overlays',
          responses: { '200': json('Badge names and meanings', { type: 'object', properties: { badges: { type: 'object', additionalProperties: { type: 'string' } } } }) },
        },
      },
      '/build.json': {
        get: {
          summary: 'Game build the data was generated from',
          responses: {
            '200': json('Build information', {
              type: 'object',
              properties: {
                build: { type: 'integer' },
                generatedAt: { type: 'string', format: 'date-time' },
                types: { type: 'object', additionalProperties: { type: 'integer' } },
              },
            }),
          },
        },
      },
      '/': { get: { summary: 'This description (alias: /openapi.json)', responses: { '200': json('OpenAPI 3 document', { type: 'object' }) } } },
    },
    'x-badges': BADGE_CATALOG,
    'x-badge-positions': BADGE_POSITION,
  };
}
