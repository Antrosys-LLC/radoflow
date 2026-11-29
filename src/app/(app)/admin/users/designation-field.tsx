"use client";

import { useState } from "react";

import { DESIGNATIONS } from "@/lib/people/designation-list";
import { designationKey, findListedDesignation } from "@/lib/people/designation-salary";

const OTHER = "__other__";
const SORTED = [...DESIGNATIONS].sort((a, b) => a.name.localeCompare(b.name));

/**
 * A designation picked from the office's list, each shown with the salary most
 * of its people are paid, plus "Other" for one that is not on it. The value
 * saved always travels in the `designation` field, whichever way it was chosen.
 *
 * `onChange` reports the designation and its usual salary (null where there is
 * no common rate, or the designation is new) so a form can offer that figure.
 */
export function DesignationField({
  defaultValue = "",
  className,
  placeholder,
  onChange,
}: {
  defaultValue?: string | null;
  className: string;
  placeholder?: string;
  onChange?: (designation: string, salary: number | null) => void;
}) {
  const initial = findListedDesignation(defaultValue);
  const initialText = (defaultValue ?? "").replace(/\s+/g, " ").trim();

  // A stored designation the list does not know starts on "Other" so it is
  // shown rather than silently dropped.
  const [choice, setChoice] = useState(
    initial ? designationKey(initial.name) : initialText ? OTHER : "",
  );
  const [custom, setCustom] = useState(initial ? "" : initialText);

  const chosen = SORTED.find((d) => designationKey(d.name) === choice);
  const value = choice === OTHER ? custom.trim() : (chosen?.name ?? "");

  return (
    <div className="space-y-2">
      <input type="hidden" name="designation" value={value} readOnly />
      <select
        value={choice}
        onChange={(event) => {
          const next = event.target.value;
          setChoice(next);
          if (next === OTHER) {
            onChange?.(custom, findListedDesignation(custom)?.salary ?? null);
            return;
          }
          const listed = SORTED.find((d) => designationKey(d.name) === next);
          onChange?.(listed?.name ?? "", listed?.salary ?? null);
        }}
        className={className}
      >
        <option value="">—</option>
        {SORTED.map((d) => (
          <option key={d.name} value={designationKey(d.name)}>
            {d.salary ? `${d.name} — Rs ${d.salary.toLocaleString("en-PK")}` : d.name}
          </option>
        ))}
        <option value={OTHER}>Other designation…</option>
      </select>
      {choice === OTHER ? (
        <input
          value={custom}
          onChange={(event) => {
            setCustom(event.target.value);
            onChange?.(event.target.value, findListedDesignation(event.target.value)?.salary ?? null);
          }}
          className={className}
          placeholder={placeholder}
          autoFocus
        />
      ) : null}
    </div>
  );
}
