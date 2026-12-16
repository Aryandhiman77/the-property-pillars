"use client";
import { useState } from "react";
import Button from "@mui/material/Button";
import { PropertyEditor } from "@/features/dashboard/property-editor";
import { plainText } from "./wizard-model";
import styles from "./wizard.module.css";

// Older rich descriptions remain byte-for-byte intact until an explicit apply.
// Editor initialisation can normalise HTML and must not itself count as an edit.
export function ProjectDescription({
  value,
  onChange,
  existing,
  error,
  onPending,
}: {
  value: string;
  onChange: (value: string) => void;
  existing: boolean;
  error?: string;
  onPending: (pending: boolean) => void;
}) {
  const [editing, setEditing] = useState(!existing),
    [draft, setDraft] = useState(value);
  return (
    <div className={styles.field} data-field="description">
      <label htmlFor="builder-project-description">Project description *</label>
      {existing ? (
        editing ? (
          <>
            <PropertyEditor
              id="builder-project-description"
              value={draft}
              onChange={(html) => {
                setDraft(html);
                onPending(true);
              }}
            />
            <div className={styles.inline}>
              <Button
                type="button"
                variant="outlined"
                onClick={() => {
                  onChange(draft);
                  onPending(false);
                  setEditing(false);
                }}
              >
                Apply description
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setDraft(value);
                  onPending(false);
                  setEditing(false);
                }}
              >
                Cancel description changes
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className={styles.description}>
              {plainText(value) || "Add a project description."}
            </p>
            <Button
              type="button"
              onClick={() => {
                setDraft(value);
                setEditing(true);
              }}
            >
              Edit description
            </Button>
          </>
        )
      ) : (
        <PropertyEditor
          id="builder-project-description"
          value={value}
          onChange={onChange}
        />
      )}
      {existing && editing && (
        <small>Apply description changes before saving the step.</small>
      )}
      {error && (
        <small className={styles.error} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
