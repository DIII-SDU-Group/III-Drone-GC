import { describe, expect, it } from "vitest";

import type { ParameterDefinition } from "../generated/contracts";
import { parseParameterValue, validationError, valueToInput } from "./parameterValue";

function parameter(value_type: ParameterDefinition["value_type"], extra: Partial<ParameterDefinition> = {}): ParameterDefinition {
  return {
    node_id: "pl_mapper",
    group_id: "perception",
    name: "/perception/pl_mapper/matching_line_max_dist",
    value_type,
    current_value: null,
    ...extra,
  };
}

describe("parameter values by schema type", () => {
  it("takes any decimal for a float whose value is whole (matching_line_max_dist 2.0 -> 3.0)", () => {
    const float = parameter("float", { current_value: 2, constraints: { minimum: 0.1 } });

    expect(valueToInput(float.current_value, float.value_type)).toBe("2.0");
    for (const text of ["3.0", "3", "3.25", " 3.5 ", "2.5e-1"]) {
      expect(validationError(float, text), text).toBeNull();
    }
    expect(parseParameterValue(float, "3.0")).toBe(3);
    expect(parseParameterValue(float, "3.25")).toBe(3.25);
  });

  it("refuses an empty or non-numeric float instead of sending 0", () => {
    const float = parameter("float");

    expect(validationError(float, "")).toBe("Value must be a number.");
    expect(validationError(float, "abc")).toBe("Value must be a number.");
    expect(validationError(float, "Infinity")).toBe("Value must be a number.");
  });

  it("refuses a decimal for an integer instead of truncating it", () => {
    const integer = parameter("integer", { current_value: 4 });

    expect(valueToInput(4, "integer")).toBe("4");
    expect(validationError(integer, "5")).toBeNull();
    expect(parseParameterValue(integer, "-5")).toBe(-5);
    for (const text of ["3.5", "3.0", "3abc", "", "1e3"]) {
      expect(validationError(integer, text), text).toBe("Value must be an integer.");
    }
  });

  it("checks bounds on the parsed number", () => {
    const float = parameter("float", { constraints: { minimum: 0.1, maximum: 5 } });

    expect(validationError(float, "0.05")).toBe("Value must be at least 0.1.");
    expect(validationError(float, "5.5")).toBe("Value must be at most 5.");
  });

  it("types arrays by schema too", () => {
    const floats = parameter("float_array", { current_value: [1, 2.5, 3] });
    const integers = parameter("integer_array", { current_value: [1, 2, 3] });

    expect(valueToInput(floats.current_value, "float_array")).toBe("1.0, 2.5, 3.0");
    expect(valueToInput(integers.current_value, "integer_array")).toBe("1, 2, 3");
    expect(parseParameterValue(floats, "1.0, 2, 3.5")).toEqual([1, 2, 3.5]);
    expect(validationError(floats, "1.0, 2, 3.5")).toBeNull();
    expect(validationError(floats, "1.0, x")).toBe("Array contains an invalid number.");
    expect(parseParameterValue(integers, "4, 5")).toEqual([4, 5]);
    expect(validationError(integers, "4, 5.5")).toBe("Array must contain only integers.");
  });

  it("types a bool array as booleans", () => {
    const flags = parameter("bool_array", { current_value: [true, false] });

    expect(valueToInput(flags.current_value, "bool_array")).toBe("true, false");
    expect(parseParameterValue(flags, "true, FALSE , True")).toEqual([true, false, true]);
    expect(validationError(flags, "true, false")).toBeNull();
    for (const text of ["true, yes", "1, 0", "true, "]) {
      const error = validationError(flags, text);
      if (text === "true, ") {
        expect(error, text).toBeNull();
      } else {
        expect(error, text).toBe("Array must contain only true or false.");
      }
    }
  });

  it("leaves strings, string arrays and booleans as they are", () => {
    expect(valueToInput("map", "string")).toBe("map");
    expect(valueToInput(["a", "b"], "string_array")).toBe("a, b");
    expect(valueToInput(true, "bool")).toBe("true");
    expect(parseParameterValue(parameter("string"), "3.0")).toBe("3.0");
    expect(parseParameterValue(parameter("bool"), "false")).toBe(false);
  });
});
