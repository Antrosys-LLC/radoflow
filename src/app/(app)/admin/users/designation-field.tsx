"use client";

import { useMemo, useState } from "react";

import {
  designationKey,
  designationOptions,
  suggestSalary,
  type SalaryPerson,
  type SalarySuggestion,
} from "@/lib/people/designation-salary";

const OTHER = "__other__";

/**
 * A designation picked from the ones people hold today, each shown with the
 * salary most of them are paid, plus "Other" for a designation not on the list.
 * The value that is saved always travels in the `designation` field, whichever
 * way it was chosen.
 *
 * `onChange` reports the designation and its usual salary (null where there is
 * no common rate, or the designation is new) so a form can offer that figure.
 */
export function DesignationField({
  people,
  defaultValue = "",
  className,
  placeholder,
  onChange,
}: {
  people: readonly SalaryPerson[];
  defaultValue?: string | null;
  className: string;
  placeholder?: string;
  onChange?: (designation: string, suggestion: SalarySuggestion | null) => void;
}) {
  const options = useMemo(() => designationOptions(people), [people]);
  const initialKey = designationKey(defaultValue);
  const initialMatch = options.find((o) => o.key === initialKey);

  // Empty means nothing chosen yet; a stored designation the list does not know
  // starts on "Other" so it is shown rather than silently dropped.
  const [choice, setChoice] = useState(initialMatch ? initialMatch.key : initialKey ? OTHER : "");
  const [custom, setCustom] = useState(initialMatch ? "" : (defaultValue ?? "").trim());

  const chosen = options.find((o) => o.key === choice);
  const value = choice === OTHER ? custom.trim() : (chosen?.label ?? "");

  const report = (designation: string) =>
    onChange?.(designation, suggestSalary(designation, people));

  return (
    <div className="space-y-2">
      <input type="hidden" name="designation" value={value} readOnly />
      <select
        value={choice}
        onChange={(event) => {
          const next = event.target.value;
          setChoice(next);
          if (next === OTHER) report(custom);
          else report(options.find((o) => o.key === next)?.label ?? "");
        }}
        className={className}
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.suggestion
              ? `${o.label} — Rs ${o.suggestion.salary.toLocaleString("en-PK")}`
              : o.label}
          </option>
        ))}
        <option value={OTHER}>Other designation…</option>
      </select>
      {choice === OTHER ? (
        <input
          value={custom}
          onChange={(event) => {
            setCustom(event.target.value);
            report(event.target.value);
          }}
          className={className}
          placeholder={placeholder}
          autoFocus
        />
      ) : null}
    </div>
  );
}
