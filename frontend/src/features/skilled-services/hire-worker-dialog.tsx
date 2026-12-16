"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Dialog from "@mui/material/Dialog";
import { Plus, X } from "lucide-react";
import {
  addressText,
  missingServiceAddressFields,
  type SavedAddress,
  type SkilledService,
} from "@the-property-pillar/contracts";
import { AddressCard, useAddressBook } from "@/features/addresses/address-book";
import { AddressEditor } from "@/features/addresses/address-editor";
import addressCss from "@/features/addresses/addresses.module.css";
import { apiRequest, ApiClientError } from "@/lib/api/client";
import type { ContactWorker } from "./worker-contact-context";
import type { Capabilities } from "./request-service";
import css from "./services.module.css";

export function HireWorkerDialog({
  worker,
  caps,
  onCreated,
  close,
}: {
  worker: ContactWorker;
  caps: Capabilities;
  onCreated: (value: { service: SkilledService; phone?: string }) => void;
  close: () => void;
}) {
  const book = useAddressBook(),
    [step, setStep] = useState<"address" | "edit" | "work">("address"),
    [selected, setSelected] = useState<string>(),
    [editing, setEditing] = useState<SavedAddress>(),
    [work, setWork] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const key = useRef(crypto.randomUUID()),
    submitted = useRef(false),
    mounted = useRef(true),
    address = book.items.find((item) => item.id === selected);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!selected && book.items.length)
      setSelected(
        (book.items.find((item) => item.isDefault) ?? book.items[0]).id,
      );
  }, [selected, book.items]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitted.current) return;
    if (!address) {
      setError("Choose a saved service address before sending your enquiry.");
      return;
    }
    if (missingServiceAddressFields(address).length) {
      setError(
        "Complete the missing address details before requesting this service.",
      );
      setEditing(address);
      setStep("edit");
      return;
    }
    if (work.trim().length < 10) {
      setError("Describe the work in at least 10 characters.");
      return;
    }
    if (!caps.instantAvailable) {
      setError("Live arrival tracking is currently unavailable for this worker. Please try again shortly.");
      return;
    }
    submitted.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{
        service: SkilledService;
        phone?: string;
      }>("/skilled-worker-services/contact", {
        method: "POST",
        body: {
          workerId: worker.id,
          source: "HIRE",
          idempotencyKey: key.current,
          request: {
            addressId: address.id,
            addressUpdatedAt: address.updatedAt,
            mode: "INSTANT",
            workType: work.trim().split("\n")[0].slice(0, 150),
            description: work.trim(),
            contactName: address.name,
            contactPhone: address.mobile,
            destinationAddress: addressText(address),
            city: address.city,
            locality: address.addressLine2 || address.city,
            landmark: address.landmark,
            latitude: address.latitude,
            longitude: address.longitude,
            destinationConfirmed: true,
            shareAddressConsent: true,
            destinationSource: "MANUAL",
          },
        },
      });
      if (mounted.current) onCreated(result);
    } catch (e) {
      if (mounted.current) {
        setError(
          e instanceof Error ? e.message : "Could not send your enquiry.",
        );
        if (
          e instanceof ApiClientError &&
          [
            "ADDRESS_CHANGED",
            "ADDRESS_NOT_FOUND",
            "ADDRESS_INCOMPLETE",
          ].includes(e.code ?? "")
        ) {
          await book.refresh();
          if (mounted.current) {
            setStep("address");
          }
        }
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
        submitted.current = false;
      }
    }
  }
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) close();
      }}
      maxWidth="md"
      fullWidth
      scroll="paper"
      PaperProps={{ className: addressCss.dialog }}
      aria-labelledby="hire-worker-title"
    >
      <div className={addressCss.dialogBody}>
        <header className={addressCss.heading}>
          <div>
            <h2 id="hire-worker-title">
              {step === "work"
                ? "What work do you want the worker to do?"
                : "Choose your service address"}
            </h2>
            <p>
              Hire {worker.name} · {worker.trade}
            </p>
          </div>
          <button
            type="button"
            className={addressCss.edit}
            disabled={busy}
            onClick={close}
            aria-label="Close hire request"
          >
            <X size={19} />
          </button>
        </header>
        {error && step !== "work" && (
          <p role="alert" className={addressCss.error}>
            {error}
          </p>
        )}
        {step === "edit" ? (
          <AddressEditor
            address={editing}
            onSaved={(next) => {
              setSelected(next.id);
              setEditing(undefined);
              setStep("address");
            }}
            onCancel={() => setStep("address")}
          />
        ) : step === "address" ? (
          <>
            <div className={addressCss.heading}>
              <p>Select an address or add a new one in this popup.</p>
              <button
                type="button"
                className={addressCss.secondary}
                onClick={() => {
                  setEditing(undefined);
                  setStep("edit");
                }}
              >
                <Plus size={16} />
                Add address
              </button>
            </div>
            {book.loading && <p role="status">Loading saved addresses…</p>}
            {book.error && (
              <p role="alert" className={addressCss.error}>
                {book.error}
                <button type="button" onClick={() => void book.refresh()}>
                  Retry
                </button>
              </p>
            )}
            {!book.items.length && !book.loading && (
              <p>No saved addresses yet. Add an address to continue.</p>
            )}
            <div className={addressCss.list}>
              {book.items.map((item) => (
                <AddressCard
                  key={item.id}
                  address={item}
                  selected={selected === item.id}
                  onSelect={() => setSelected(item.id)}
                  onEdit={() => {
                    setEditing(item);
                    setStep("edit");
                  }}
                />
              ))}
            </div>
            <div className={addressCss.actions}>
              <button
                type="button"
                className={addressCss.secondary}
                onClick={close}
              >
                Cancel
              </button>
              <button
                type="button"
                className={addressCss.primary}
                disabled={!address}
                onClick={() => {
                  if (address) {
                    if (missingServiceAddressFields(address).length) {
                      setError(
                        "Please fill the missing details in this address to continue.",
                      );
                      setEditing(address);
                      setStep("edit");
                      return;
                    }
                    book.choose(address);
                    setStep("work");
                  }
                }}
              >
                Use this address
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={submit}
            className={css.form + " " + addressCss.workForm}
            noValidate
          >
            {address && <AddressCard address={address} />}
            <button
              type="button"
              className={addressCss.edit}
              disabled={busy}
              onClick={() => setStep("address")}
            >
              Change address
            </button>
            <label className={css.field}>
              Work details *
              <textarea
                name="work"
                value={work}
                onChange={(e) => {
                  setWork(e.target.value);
                  setError("");
                }}
                required
                minLength={10}
                maxLength={4000}
                rows={4}
                disabled={busy}
                placeholder={`e.g. Describe the ${worker.trade.toLowerCase()} work, repairs or installation you need.`}
              />
            </label>
            {error && (
              <p className={css.error} role="alert">
                {error}
              </p>
            )}
            <div className={addressCss.actions}>
              <button
                type="button"
                className={addressCss.secondary}
                disabled={busy}
                onClick={() => setStep("address")}
              >
                Back
              </button>
              <button
                type="submit"
                className={addressCss.primary}
                disabled={busy}
              >
                {busy ? "Sending…" : "Send enquiry"}
              </button>
            </div>
          </form>
        )}
      </div>
    </Dialog>
  );
}
