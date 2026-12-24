import { readFileSync } from 'node:fs';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

interface MediaType {
  schema?: unknown;
}
interface Header {
  required?: boolean;
  schema?: unknown;
}
interface ResponseSpec {
  content?: Record<string, MediaType>;
  headers?: Record<string, Header>;
}
interface Operation {
  operationId: string;
  responses: Record<string, ResponseSpec>;
}
interface OpenApiDoc {
  paths: Record<string, Record<string, Operation>>;
  components: Record<string, unknown>;
}

const doc = parse(
  readFileSync(new URL('../../openapi.yaml', import.meta.url), 'utf8'),
) as OpenApiDoc;

// OpenAPI keywords such as `example` and `x-*` extensions aren't JSON Schema, hence strict: false.
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);
ajv.addSchema({ $id: 'openapi.json', components: doc.components });

const operations = new Map<string, Operation>();
for (const pathItem of Object.values(doc.paths)) {
  for (const operation of Object.values(pathItem)) {
    operations.set(operation.operationId, operation);
  }
}

const validators = new Map<unknown, ValidateFunction>();
function validatorFor(schema: unknown): ValidateFunction {
  let validate = validators.get(schema);
  if (!validate) {
    // Point local refs (#/components/...) at the registered document.
    const rewritten = JSON.parse(
      JSON.stringify(schema).replaceAll('"#/components/', '"openapi.json#/components/'),
    ) as object;
    validate = ajv.compile(rewritten);
    validators.set(schema, validate);
  }
  return validate;
}

function check(value: unknown, schema: unknown, what: string): void {
  const validate = validatorFor(schema);
  if (!validate(value)) {
    throw new Error(`${what} does not match the contract: ${ajv.errorsText(validate.errors)}`);
  }
}

/** Every (operationId, status) pair documented in openapi.yaml. */
export function documentedResponses(): { operationId: string; status: string }[] {
  return [...operations.values()].flatMap((op) =>
    Object.keys(op.responses).map((status) => ({ operationId: op.operationId, status })),
  );
}

/**
 * Throws unless the response matches openapi.yaml for the operation: documented status,
 * Content-Type, body schema and required headers. Resolves to the parsed JSON body, the text
 * body, or undefined when the contract documents no body.
 */
export async function expectToMatchContract(res: Response, operationId: string): Promise<unknown> {
  const operation = operations.get(operationId);
  if (!operation) throw new Error(`Unknown operationId "${operationId}" in openapi.yaml`);

  const where = `${operationId} ${res.status}`;
  const spec = operation.responses[String(res.status)];
  if (!spec) {
    const documented = Object.keys(operation.responses).join(', ');
    throw new Error(`${operationId}: status ${res.status} is not documented (${documented})`);
  }

  for (const [name, header] of Object.entries(spec.headers ?? {})) {
    const value = res.headers.get(name);
    if (value === null) {
      if (header.required) throw new Error(`${where}: required header ${name} is missing`);
      continue;
    }
    if (header.schema) check(value, header.schema, `${where} header ${name}`);
  }

  if (!spec.content) return undefined;

  const contentType = (res.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? '';
  const media = spec.content[contentType];
  if (!media) {
    const allowed = Object.keys(spec.content).join(', ');
    throw new Error(`${where}: Content-Type "${contentType}" is not documented (${allowed})`);
  }

  const text = await res.clone().text();
  const body: unknown = contentType === 'application/json' ? JSON.parse(text) : text;
  if (media.schema) check(body, media.schema, `${where} body`);
  return body;
}
