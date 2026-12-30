"use client";
import { useEffect, useRef, useState } from "react";
import { apiRequest, ApiClientError } from "@/lib/api/client";
import { MaterialInput } from "./material-fields";
import Button from "@mui/material/Button";

type Props = {
  number: string;
  name?: string;
  kind: "agent" | "project" | "promoter";
  state?: string;
  chooseKind?: boolean;
};
type Match = { result: Record<string, unknown>; sourceUrl: string };
export function ReraLookup(props: Props) {
  if (!props.number.trim()) return null;
  return (
    <Lookup
      key={JSON.stringify([props.number, props.name, props.kind, props.state])}
      {...props}
    />
  );
}
function Lookup({ number, name = "", kind, state, chooseKind }: Props) {
  const [registeredName, setName] = useState(name),
    [recordKind, setKind] = useState(kind);
  const [stateName, setStateName] = useState(state ?? "");
  const [match, setMatch] = useState<Match>(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  function reset() {
    active.current?.abort();
    setMatch(undefined);
    setMessage("");
    setBusy(false);
  }
  async function check() {
    reset();
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    try {
      const data = await apiRequest<Match>("/profiles/rera/verify", {
        method: "POST",
        body: {
          number: number.trim(),
          name: registeredName.trim(),
          kind: recordKind,
          state: stateName.trim() || undefined,
        },
        signal: request.signal,
      });
      if (!request.signal.aborted) setMatch(data);
    } catch (e) {
      if (!request.signal.aborted)
        setMessage(
          e instanceof ApiClientError
            ? e.message
            : "RERA verification is temporarily unavailable.",
        );
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
      {chooseKind && (
        <label>
          Registration type{" "}
          <select
            value={recordKind}
            onChange={(e) => {
              reset();
              setKind(e.target.value as Props["kind"]);
            }}
          >
            <option value="promoter">Promoter</option>
            <option value="agent">Agent</option>
            <option value="project">Project</option>
          </select>
        </label>
      )}
      <label>
        Registered {recordKind} name
        <MaterialInput
          value={registeredName}
          maxLength={200}
          onChange={(e) => {
            reset();
            setName(e.target.value);
          }}
        />
      </label>
      {!state && (
        <label>
          Registration state (optional)
          <MaterialInput
            value={stateName}
            placeholder="e.g. Haryana"
            maxLength={100}
            onChange={(event) => {
              reset();
              setStateName(event.target.value);
            }}
          />
        </label>
      )}
      <Button
        type="button"
        variant="outlined"
        disabled={
          busy || number.trim().length < 2 || registeredName.trim().length < 2
        }
        onClick={check}
      >
        {busy ? "Checking registration…" : "Verify RERA number"}
      </Button>
      {message && <small role="alert">{message}</small>}
      {match && (
        <div role="status">
          <a href={match.sourceUrl} target="_blank" rel="noopener noreferrer">
            View official registration record ↗
          </a>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {JSON.stringify({ result: match.result }, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
