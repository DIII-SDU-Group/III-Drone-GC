import type { ParameterDefinition } from "../generated/contracts";

// Parameter values in the Configuration editor, by the manifest's value_type
// (the parameter schema's type), never by the shape of the current value.

// Parsed by the manifest's value_type, never by the shape of the current
// value. A JSON number carries no int/float distinction (3.0 goes out as 3);
// the configuration server converts it to the schema type.
export function parseParameterValue(parameter: Pick<ParameterDefinition, "value_type">, valueText: string): unknown {
  switch (parameter.value_type) {
    case "bool":
      return valueText === "true";
    case "integer":
      return parseInteger(valueText);
    case "float":
      return parseFloatText(valueText);
    case "integer_array":
      return splitArray(valueText).map(parseInteger);
    case "float_array":
      return splitArray(valueText).map(parseFloatText);
    case "bool_array":
      return splitArray(valueText).map(parseBoolText);
    case "string_array":
      return splitArray(valueText);
    case "string":
    default:
      return valueText;
  }
}

// A whole number written as such ("3", "-2", "+4"); anything else is NaN,
// never truncated ("3.5" or "3abc" is not 3).
function parseInteger(text: string): number {
  const trimmed = text.trim();
  return /^[+-]?\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

// "true" or "false" (any case); anything else is null, never a guess.
function parseBoolText(text: string): boolean | null {
  const lowered = text.trim().toLowerCase();
  return lowered === "true" ? true : lowered === "false" ? false : null;
}

// Any finite decimal ("3", "3.0", "2.5e-3"); an empty field is NaN, not 0.
function parseFloatText(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? Number.NaN : Number(trimmed);
}

export function validationError(parameter: ParameterDefinition, valueText: string): string | null {
  if (parameter.readonly) {
    return "Parameter is read-only.";
  }
  const parsed = parseParameterValue(parameter, valueText);
  if ((parameter.value_type === "integer" || parameter.value_type === "float") && typeof parsed === "number") {
    if (!Number.isFinite(parsed)) {
      return parameter.value_type === "integer" ? "Value must be an integer." : "Value must be a number.";
    }
    if (parameter.constraints?.minimum != null && parsed < parameter.constraints.minimum) {
      return `Value must be at least ${parameter.constraints.minimum}.`;
    }
    if (parameter.constraints?.maximum != null && parsed > parameter.constraints.maximum) {
      return `Value must be at most ${parameter.constraints.maximum}.`;
    }
  }
  if (parameter.value_type.endsWith("_array") && Array.isArray(parsed) && parsed.some((value) => typeof value === "number" && !Number.isFinite(value))) {
    return parameter.value_type === "integer_array" ? "Array must contain only integers." : "Array contains an invalid number.";
  }
  if (parameter.value_type === "bool_array" && Array.isArray(parsed) && parsed.some((value) => value === null)) {
    return "Array must contain only true or false.";
  }
  if (parameter.constraints?.regex && typeof parsed === "string" && !new RegExp(parameter.constraints.regex).test(parsed)) {
    return "Value does not match the required pattern.";
  }
  return null;
}

// Shown by the schema type: a float keeps its decimal point (3.0, not 3), so
// a whole-number float never looks like an integer.
export function valueToInput(value: unknown, valueType: ParameterDefinition["value_type"]): string {
  const element = (item: unknown) =>
    (valueType === "float" || valueType === "float_array") && typeof item === "number" && Number.isInteger(item)
      ? item.toFixed(1)
      : String(item);
  if (Array.isArray(value)) {
    return value.map(element).join(", ");
  }
  if (valueType === "bool") {
    return value ? "true" : "false";
  }
  if (value === undefined || value === null) {
    return "";
  }
  return element(value);
}

export function splitArray(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}
