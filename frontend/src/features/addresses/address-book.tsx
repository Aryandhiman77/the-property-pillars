"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Dialog from "@mui/material/Dialog";
import { MapPin, Plus, Pencil, MoreVertical, Trash2 } from "lucide-react";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import {
  addressText,
  missingServiceAddressFields,
  type SavedAddress,
} from "@the-property-pillar/contracts";
import {
  type LocationAddressDraft,
  writeGuestLocationAddress,
  readGuestLocationAddress,
  guestLocationAddressInitialized,
} from "@/features/location/location-address";
import type { AuthSession } from "@/features/auth/types";
import { apiRequest } from "@/lib/api/client";
import { useSiteLocation } from "@/features/location/site-location";
import {
  acquireServiceLocation,
  type ServiceFix,
} from "@/features/skilled-services/gps";
import { googleMapsPinUrl } from "@/features/location/precise-location";
import { AddressEditor } from "./address-editor";
import css from "./addresses.module.css";

type AddressState = {
  items: SavedAddress[];
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  saved: (address: SavedAddress) => void;
  remove: (address: SavedAddress) => Promise<void>;
  fix?: ServiceFix;
  locating: boolean;
  locationError: string;
  locate: () => Promise<ServiceFix | undefined>;
  locateAddress: () => Promise<ServiceFix | undefined>;
  choose: (address: SavedAddress) => void;
  locationDraft: LocationAddressDraft | null;
};
const Context = createContext<AddressState | null>(null);
export function AddressBookProvider({
  session,
  sessionState,
  children,
}: {
  session: AuthSession | null | undefined;
  sessionState?: string;
  children: ReactNode;
}) {
  const [items, setItems] = useState<SavedAddress[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [fix, setFix] = useState<ServiceFix>(),
    [locating, setLocating] = useState(false),
    [locationError, setLocationError] = useState(""),
    [loadedFor, setLoadedFor] = useState<AuthSession | null>(),
    [savingLocation, setSavingLocation] = useState(false),
    [autoSaveEligible,setAutoSaveEligible]=useState(false),
    [dismissedCandidate, setDismissedCandidate] =
      useState<LocationAddressDraft | null>(null);
  const seedRequest = useRef<AbortController | null>(null);
  const owner = useRef(session),
    stateOwner = useRef(session),
    controller = useRef<AbortController | null>(null),
    pending = useRef<Promise<ServiceFix | undefined> | null>(null),
    fixRef = useRef(fix);
  fixRef.current = fix;
  owner.current = session;
  const { place, status, selectPlace, addressCandidate, setAddressCandidate } =
    useSiteLocation();
  const firstGuest=useRef<{raw:string;value:LocationAddressDraft}|null>(null);
  const cachedGuest=readGuestLocationAddress();
  if(cachedGuest){
    const raw=JSON.stringify(cachedGuest);
    if(firstGuest.current?.raw!==raw)firstGuest.current={raw,value:cachedGuest};
  }else firstGuest.current=null;
  const placeRef = useRef(place);
  placeRef.current = place;
  useEffect(() => {
    if (
      place?.source !== "GPS" ||
      place.latitude == null ||
      place.longitude == null ||
      !place.accuracy ||
      !place.deviceAt ||
      Date.now() - place.deviceAt > 30000
    )
      return;
    setFix({
      latitude: place.latitude,
      longitude: place.longitude,
      accuracy: place.accuracy,
      deviceAt: place.deviceAt,
      speed: null,
      heading: null,
      sequence: 1,
    });
  }, [place]);
  const refresh = useCallback(async () => {
    if (!session) return;
    const active = session;
    setLoadedFor(undefined);
    setLoading(true);
    setError("");
    try {
      const value = await apiRequest<{ items: SavedAddress[];autoSaveEligible:boolean }>(
        "/account/addresses",
      );
      if (owner.current === active) {
        setItems(value.items);
        setAutoSaveEligible(value.autoSaveEligible===true&&value.items.length===0);
        setLoadedFor(active);
      }
    } catch (e) {
      if (owner.current === active)
        setError(
          e instanceof Error ? e.message : "Addresses could not be loaded.",
        );
    } finally {
      if (owner.current === active) setLoading(false);
    }
  }, [session]);
  useEffect(() => {
    if (
      stateOwner.current !== session &&
      placeRef.current?.source === "ADDRESS"
    )
      selectPlace(null);
    stateOwner.current = session;
    setItems([]);
    setSavingLocation(false);
    setAutoSaveEligible(false);
    setLoadedFor(undefined);
    setFix(undefined);
    setError("");
    setLocationError("");
    void refresh();
    return () => {
      controller.current?.abort();
      seedRequest.current?.abort();
      pending.current = null;
    };
  }, [session, refresh, selectPlace]);
  useEffect(() => {
    if (sessionState === "guest" && addressCandidate)
      writeGuestLocationAddress(addressCandidate);
  }, [sessionState, addressCandidate]);
  useEffect(()=>{
    if(session&&loadedFor===session&&!autoSaveEligible)writeGuestLocationAddress(null);
  },[session,loadedFor,autoSaveEligible]);
  useEffect(() => {
    if (!session || loadedFor !== session || !autoSaveEligible || items.length) return;
    const candidate=readGuestLocationAddress()??addressCandidate;
    if (!candidate?.postalCode.trim() || !candidate.countryCode)
      return;
    const c = new AbortController(),
      active = session;
    seedRequest.current = c;
    setSavingLocation(true);
    const address = {...candidate};
    delete address.country;
    delete address.stateCode;
    void apiRequest<{ address: SavedAddress|null; created: boolean }>(
      "/account/addresses/from-location",
      { method: "POST", body: address, signal: c.signal },
    )
      .then((result) => {
        if (c.signal.aborted || owner.current !== active) return;
        setAutoSaveEligible(false);
        const savedAddress=result.address;
        if(savedAddress)setItems((old) => {
          const current = old.find(item => item.id === savedAddress.id);
          if(current?.updatedAt === savedAddress.updatedAt) return old;
          return current ? old.map(item => item.id === savedAddress.id ? savedAddress : item) : [...old,savedAddress];
        });
        setSavingLocation(false);
        writeGuestLocationAddress(null);
        setAddressCandidate(null);
        window.dispatchEvent(new Event("tpp:shared-address-changed"));
      })
      .catch((e) => {
        if (!c.signal.aborted && owner.current === active)
          setError(
            e instanceof Error
              ? e.message
              : "Your location address could not be saved. Please retry.",
          );
      })
      .finally(() => {
        if (!c.signal.aborted && owner.current === active)
          setSavingLocation(false);
      });
    return () => {
      c.abort();
    };
  }, [session, loadedFor, addressCandidate, setAddressCandidate,autoSaveEligible,items.length]);
  const choose = useCallback(
    (address: SavedAddress) =>
      selectPlace({
        city: address.city,
        county: address.county,
        state: address.state,
        countryCode: address.countryCode,
        area: address.addressLine2,
        postalCode: address.postalCode,
        latitude: address.latitude,
        longitude: address.longitude,
        source: "ADDRESS",
        addressId: address.id,
        updatedAt: Date.now(),
      }),
    [selectPlace],
  );
  useEffect(() => {
    if (session && stateOwner.current === session && items.length) {
      if (status === "loading") return;
      const selected =
        place?.source === "ADDRESS"
          ? items.find((item) => item.id === place.addressId)
          : undefined;
      const address =
        selected ?? items.find((item) => item.isDefault) ?? items[0];
      if (!selected && address.source === "GPS") return;
      if (
        !place ||
        (place.source === "ADDRESS" &&
          (place.addressId == null ||
            (selected != null &&
              (place.latitude !== address.latitude ||
                place.longitude !== address.longitude ||
                place.area !== address.addressLine2 ||
                place.city !== address.city ||
                place.countryCode !== address.countryCode)))) ||
        (place.latitude == null &&
          place.city.toLowerCase() === address.city.toLowerCase())
      )
        choose(address);
    }
  }, [session, items, place, choose, status]);
  const acquire = useCallback(
    function acquire(addressOnly: boolean): Promise<ServiceFix | undefined> {
      if (pending.current)
        return pending.current.then((next) =>
          addressOnly || !next || next.accuracy <= 50 ? next : acquire(false),
        );
      if (
        stateOwner.current === session &&
        fixRef.current &&
        (addressOnly || fixRef.current.accuracy <= 50) &&
        Date.now() - fixRef.current.deviceAt < 30000
      )
        return Promise.resolve(fixRef.current);
      const active = session,
        c = new AbortController();
      controller.current?.abort();
      controller.current = c;
      setLocating(true);
      setLocationError("");
      pending.current = (async () => {
        try {
          const next = await acquireServiceLocation(
            addressOnly ? { allowApproximate:true } : {},
            c.signal,
          );
          if (c.signal.aborted || owner.current !== active) return;
          setFix(next);
          return next;
        } catch (e) {
          if (!c.signal.aborted && owner.current === active)
            setLocationError(
              addressOnly
                ? "Choose a pin on the map or paste a Maps link to set this address."
                : e instanceof Error
                  ? e.message
                  : "Location could not be obtained.",
            );
          return undefined;
        } finally {
          if (controller.current === c) {
            setLocating(false);
            pending.current = null;
          }
        }
      })();
      return pending.current;
    },
    [session],
  );
  const locate = useCallback(() => acquire(false), [acquire]);
  const locateAddress = useCallback(() => acquire(true), [acquire]);
  const saved = (address: SavedAddress) => {
    if (owner.current !== session) return;
    setAutoSaveEligible(false);
    setItems((old) =>
      [
        address,
        ...old
          .filter((item) => item.id !== address.id)
          .map((item) =>
            address.isDefault ? { ...item, isDefault: false } : item,
          ),
      ].sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
    );
    if (address.isDefault) void refresh();
    window.dispatchEvent(new Event("tpp:shared-address-changed"));
  };
  const visible = Boolean(session && stateOwner.current === session);
  const remove=async(address:SavedAddress)=>{
    if(!session)return;
    const active=session;
    await apiRequest(`/account/addresses/${address.id}`,{method:"DELETE"});
    if(owner.current!==active)return;
    setAutoSaveEligible(false);
    setItems(old=>old.filter(item=>item.id!==address.id));
    const current=placeRef.current;
    if(current?.source==="ADDRESS"&&current.addressId===address.id)
      selectPlace({...current,addressId:undefined,source:"MANUAL"});
    window.dispatchEvent(new Event("tpp:shared-address-changed"));
    await refresh();
  };
  const postalDraft=sessionState==="guest" ? firstGuest.current?.value??(!guestLocationAddressInitialized()?addressCandidate:null) : autoSaveEligible ? firstGuest.current?.value??addressCandidate : null;
  return (
    <Context.Provider
      value={{
        items: visible ? items : [],
        loading: loading || savingLocation,
        error,
        refresh,
        saved,
        remove,
        fix: visible ? fix : undefined,
        locating,
        locationError,
        locate,
        locateAddress,
        choose,
        locationDraft: addressCandidate,
      }}
    >
      {children}
      {postalDraft &&
        dismissedCandidate !== postalDraft &&
        (sessionState === "guest" ||
          (session && loadedFor === session)) &&
        (!postalDraft.postalCode.trim() ||
          !postalDraft.countryCode) && (
          <LocationPostalSetup
            draft={postalDraft}
            onChange={next=>{if(sessionState==="guest"||firstGuest.current)writeGuestLocationAddress(next,true);setAddressCandidate(next);}}
            onClose={() => setDismissedCandidate(postalDraft)}
          />
        )}
    </Context.Provider>
  );
}
function LocationPostalSetup({
  draft,
  onChange,
  onClose,
}: {
  draft: LocationAddressDraft;
  onChange: (value: LocationAddressDraft) => void;
  onClose: () => void;
}) {
  const { countryOptions } = useSiteLocation();
  const [postal, setPostal] = useState(draft.postalCode),
    [country, setCountry] = useState(draft.countryCode || "IN"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{ className: css.dialog }}
      aria-labelledby="location-postal-title"
    >
      <form
        className={css.dialogBody}
        onSubmit={async (event) => {
          event.preventDefault();
          if (
            !postal.trim() ||
            (country === "IN" && !/^[1-9]\d{5}$/.test(postal.trim()))
          ) {
            setError("Enter a valid postal code to save this address.");
            return;
          }
          setBusy(true);
          let details = { city: draft.city, state: draft.state };
          if (country === "IN")
            try {
              details = await apiRequest<{ city: string; state: string }>(
                "/locations/pincode/" + postal.trim(),
              );
            } catch {
              // The reverse-geocoded city/state remain usable when the postal
              // provider is temporarily unavailable.
              if(!draft.city){setError("Enter your city in My addresses after confirming this postal code.");}
            }
          onChange({
            ...draft,
            ...details,
            countryCode: country,
            postalCode: postal.trim(),
          });
        }}
      >
        <h2 id="location-postal-title">Save your location</h2>
        <p>
          Confirm your postal code. You can complete the street and landmark
          when requesting a service.
        </p>
        <label className={css.field}>
          Country
          <select value={country} onChange={(e) => setCountry(e.target.value)}>
            {countryOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className={css.field}>
          Postal code *
          <input
            name="postalCode"
            required
            maxLength={20}
            value={postal}
            onChange={(e) => {
              setPostal(e.target.value);
              setError("");
            }}
            aria-invalid={Boolean(error)}
          />
        </label>
        {error && (
          <p role="alert" className={css.error}>
            {error}
          </p>
        )}
        <div className={css.actions}>
          <button type="button" className={css.secondary} onClick={onClose}>
            Later
          </button>
          <button className={css.primary} disabled={busy}>
            {busy ? "Saving…" : "Save location"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export function useAddressBook() {
  const context = useContext(Context);
  if (!context)
    throw new Error("Address book requires the signed-in account scope.");
  return context;
}
export function AddressCard({
  address,
  selected,
  onSelect,
  onEdit,
}: {
  address: SavedAddress;
  selected?: boolean;
  onSelect?: () => void;
  onEdit?: () => void;
}) {
  const book = useAddressBook(),
    [anchor, setAnchor] = useState<HTMLElement | null>(null),
    [settingDefault, setSettingDefault] = useState(false),
    [defaultError, setDefaultError] = useState(""),
    [confirmDelete,setConfirmDelete]=useState(false),
    [deleting,setDeleting]=useState(false),
    [deleteError,setDeleteError]=useState("");
  async function deleteAddress(){
    if(deleting)return;
    setDeleting(true);setDeleteError("");
    try{await book.remove(address);setConfirmDelete(false);}
    catch(error){setDeleteError(error instanceof Error?error.message:"Address could not be deleted.");}
    finally{setDeleting(false);}
  }
  async function setDefault() {
    setAnchor(null);
    setSettingDefault(true);
    setDefaultError("");
    try {
      const updated = await apiRequest<SavedAddress>(
        `/account/addresses/${address.id}/default`,
        { method: "PATCH", body: { updatedAt: address.updatedAt } },
      );
      book.saved(updated);
    } catch (e) {
      setDefaultError(
        e instanceof Error
          ? e.message
          : "Default address could not be changed.",
      );
      void book.refresh();
    } finally {
      setSettingDefault(false);
    }
  }
  return (
    <article className={css.address} data-selected={selected || undefined}>
      <MapPin className={css.addressPin} size={19} aria-hidden="true"/>
      <div className={css.addressTop}>
        {onSelect ? (
          <label>
            <input
              type="radio"
              name="serviceAddress"
              checked={Boolean(selected)}
              onChange={onSelect}
            />
            <strong>{address.name}</strong>
          </label>
        ) : (
          <strong>{address.name}</strong>
        )}
        {address.isDefault && <small>Default</small>}
        {onEdit && (
          <button type="button" className={css.edit} onClick={onEdit} disabled={deleting||settingDefault||book.loading}>
            <Pencil size={14} />
            Edit
          </button>
        )}
        <button type="button" className={`${css.edit} ${css.delete}`} aria-label={`Delete address for ${address.name}`} disabled={deleting||settingDefault||book.loading} onClick={()=>{setDeleteError("");setConfirmDelete(true);}}>
          <Trash2 size={14} aria-hidden="true"/>Delete
        </button>
        {!address.isDefault && (
          <button
            type="button"
            className={css.edit}
            disabled={settingDefault||deleting||book.loading}
            aria-label={`Address options for ${address.name}`}
            aria-haspopup="menu"
            aria-expanded={Boolean(anchor)}
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            <MoreVertical size={17} />
          </button>
        )}
        <Menu
          anchorEl={anchor}
          open={Boolean(anchor)}
          onClose={() => setAnchor(null)}
          slotProps={{ paper: { className: css.addressMenu } }}
        >
          <MenuItem onClick={() => void setDefault()}>Set as default</MenuItem>
        </Menu>
      </div>
      {defaultError && (
        <p className={css.error} role="alert">
          {defaultError}
        </p>
      )}
      <p className={css.addressText}>{addressText(address)}</p>
      {missingServiceAddressFields(address).length > 0 && (
        <small className={css.error}>
          Complete{" "}
          {missingServiceAddressFields(address)
            .map((field) => field.label.toLowerCase())
            .join(", ")}{" "}
          before requesting a service.
        </small>
      )}
      <p className={css.addressPhone}>
        <bdi>{address.mobile}</bdi>
      </p>
      <a
        href={googleMapsPinUrl(address)}
        target="_blank"
        rel="noopener noreferrer"
      >
        <MapPin size={13} />
        View on map
      </a>
      <Dialog open={confirmDelete} onClose={deleting?undefined:()=>setConfirmDelete(false)} maxWidth="xs" fullWidth PaperProps={{className:css.dialog}} aria-labelledby={`delete-address-${address.id}`}>
        <div className={css.dialogBody}>
          <h3 id={`delete-address-${address.id}`}>Delete address?</h3>
          <p>Remove this saved address for {address.name}?</p>
          {address.isDefault&&book.items.length>1&&<p>Another saved address will become your default.</p>}
          {deleteError&&<p role="alert" className={css.error}>{deleteError}</p>}
          <div className={css.actions}>
            <button type="button" className={css.secondary} disabled={deleting} onClick={()=>setConfirmDelete(false)} autoFocus>Cancel</button>
            <button type="button" className={`${css.secondary} ${css.delete}`} disabled={deleting} onClick={()=>void deleteAddress()}><Trash2 size={15} aria-hidden="true"/>{deleting?"Deleting…":"Delete address"}</button>
          </div>
        </div>
      </Dialog>
    </article>
  );
}
export function MyAddresses() {
  const book = useAddressBook(),
    [editing, setEditing] = useState<SavedAddress | "new">();
  return (
    <section
      id="account-field-location"
      className={css.book}
      aria-label="My addresses"
    >
      <div className={`${css.heading} ${css.bookHeading}`}>
        <div>
          <h3>My addresses</h3>
          <p>
            Your first location is saved here. Complete its details before
            requesting a service.
          </p>
        </div>
        <button
          type="button"
          className={`${css.secondary} ${css.bookAddButton}`}
          onClick={() => setEditing("new")}
        >
          <Plus size={16} />
          Add address
        </button>
      </div>
      {book.loading && <p role="status">Loading addresses…</p>}
      {book.error && (
        <p role="alert" className={css.error}>
          {book.error}{" "}
          <button type="button" onClick={() => void book.refresh()}>
            Retry
          </button>
        </p>
      )}
      {!book.loading && !book.items.length && !book.error && (
        <div className={css.emptyState}>
          <span className={css.emptyIcon} aria-hidden="true">
            <MapPin size={28} strokeWidth={1.8} />
          </span>
          <h4>No saved addresses yet</h4>
          <p>
            Add your home, office, or service location so clients can find you
            easily.
          </p>
          <button
            type="button"
            className={`${css.secondary} ${css.bookAddButton}`}
            onClick={() => setEditing("new")}
          >
            <Plus size={15} aria-hidden="true" />
            Add your first address
          </button>
        </div>
      )}
      <div className={css.list}>
        {book.items.map((address) => (
          <AddressCard
            key={address.id}
            address={address}
            onEdit={() => setEditing(address)}
          />
        ))}
      </div>
      {editing && (
        <Dialog
          open
          onClose={() => setEditing(undefined)}
          maxWidth="md"
          fullWidth
          scroll="paper"
          PaperProps={{ className: css.dialog }}
          aria-label={editing === "new" ? "Add address" : "Edit address"}
        >
          <div className={css.dialogBody}>
            <AddressEditor
              address={editing === "new" ? undefined : editing}
              onSaved={() => setEditing(undefined)}
              onCancel={() => setEditing(undefined)}
            />
          </div>
        </Dialog>
      )}
    </section>
  );
}
