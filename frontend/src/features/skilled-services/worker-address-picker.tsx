"use client";
import { useState } from "react";
import Dialog from "@mui/material/Dialog";
import { Plus, X } from "lucide-react";
import {
  addressText,
  missingServiceAddressFields,
  type SavedAddress,
} from "@the-property-pillar/contracts";
import { useAddressBook } from "@/features/addresses/address-book";
import { AddressEditor } from "@/features/addresses/address-editor";
import addressCss from "@/features/addresses/addresses.module.css";
import css from "./services.module.css";

export function WorkerAddressPicker({
  selected,
  onSelect,
  disabled,
}: {
  selected?: string;
  onSelect: (id: string) => void;
  disabled: boolean;
}) {
  const book = useAddressBook(),
    [editor, setEditor] = useState<{ address?: SavedAddress }>();
  return (
    <>
      <div className={addressCss.heading + " " + css.workerAddressHeading}>
        <div>
          <h3>Your current saved address *</h3>
          <p>Select the address where you are starting this service.</p>
        </div>
        <button
          type="button"
          className={css.secondary}
          disabled={disabled}
          onClick={() => setEditor({})}
        >
          <Plus size={16} />
          Add address
        </button>
      </div>
      {book.loading && <p role="status">Loading your saved addresses…</p>}
      {book.error && (
        <p role="alert" className={css.error}>
          {book.error}
          <button
            type="button"
            disabled={disabled}
            onClick={() => void book.refresh()}
          >
            Retry
          </button>
        </p>
      )}
      {!book.loading && !book.items.length && (
        <p>
          No saved addresses yet. Add an address and confirm its map pin to
          continue.
        </p>
      )}
      <div
        className={addressCss.list}
        role="radiogroup"
        aria-label="Your current saved address"
        aria-required="true"
      >
        {book.items.map((address) => {
          const missing = missingServiceAddressFields(address);
          return (
            <div
              key={address.id}
              className={addressCss.address}
              data-selected={selected === address.id || undefined}
            >
              <label className={css.check}>
                <input
                  type="radio"
                  name="workerAddress"
                  value={address.id}
                  checked={selected === address.id}
                  disabled={disabled || Boolean(missing.length)}
                  onChange={() => onSelect(address.id)}
                />
                <span>
                  <strong>{address.name}</strong>
                  <span style={{ display: "block", overflowWrap: "anywhere" }}>
                    {addressText(address)}
                  </span>
                </span>
              </label>
              {missing.length > 0 && (
                <p className={css.small}>
                  Complete the address and its map pin to select it.{" "}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setEditor({ address })}
                  >
                    Complete address
                  </button>
                </p>
              )}
            </div>
          );
        })}
      </div>
      <Dialog
        open={Boolean(editor)}
        onClose={() => setEditor(undefined)}
        fullWidth
        maxWidth="md"
        scroll="paper"
        PaperProps={{ className: addressCss.dialog }}
        aria-labelledby="worker-start-address-title"
      >
        <div className={addressCss.dialogBody}>
          <header className={addressCss.heading}>
            <h2 id="worker-start-address-title">
              {editor?.address ? "Complete address" : "Add address"}
            </h2>
            <button
              type="button"
              className={addressCss.edit}
              onClick={() => setEditor(undefined)}
              aria-label="Close address editor"
            >
              <X size={18} />
            </button>
          </header>
          {editor && (
            <AddressEditor
              address={editor.address}
              onCancel={() => setEditor(undefined)}
              onSaved={(address) => {
                onSelect(address.id);
                setEditor(undefined);
              }}
            />
          )}
        </div>
      </Dialog>
    </>
  );
}
