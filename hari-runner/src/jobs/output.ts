import { Ajv, type ValidateFunction } from "ajv";
import { z } from "zod";
import { errorMessage, RunnerError } from "../errors.js";

const objectSchema = z.record(z.string(), z.unknown());

function compile(schema: Record<string, unknown>): ValidateFunction {
  // A new instance each time, because Ajv keeps every schema it has seen in memory.
  return new Ajv({ strict: false, allErrors: true, validateFormats: false }).compile(schema);
}

/** Reject an unusable schema when the job is created, not hours later when it runs. */
export function assertValidSchema(schema: Record<string, unknown>): void {
  try {
    compile(schema);
  } catch (error) {
    throw new RunnerError("invalid_request", `schema is not valid JSON Schema: ${errorMessage(error)}`, { cause: error });
  }
}

/** Models often wrap JSON in a code fence or add a sentence around it. */
function extractObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end < start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

/** Turn an answer into data that is guaranteed to match the schema, or throw. */
export function parseStructured(schema: Record<string, unknown>, output: { text: string; json?: unknown }): Record<string, unknown> {
  const data = objectSchema.safeParse(output.json ?? extractObject(output.text));
  if (!data.success) throw new RunnerError("invalid_output", "The answer was not a JSON object.");
  const validate = compile(schema);
  if (!validate(data.data)) {
    const problem = validate.errors?.[0];
    throw new RunnerError(
      "invalid_output",
      `The answer did not match the schema: ${problem ? `${problem.instancePath || "answer"} ${problem.message ?? "is not valid"}` : "unknown reason"}`,
    );
  }
  return data.data;
}
