import {useEffect, useState} from "react";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {apiRequest} from "@/lib/api/client";

export function usePropertyContactProfile(enabled: boolean) {
  const auth = useMarketplaceAuth();
  const session = auth?.session;
  type Contact = {id?: string; fullName: string; email: string | null; emailVerifiedAt?:string|null; phone: string | null; phoneVerifiedAt?:string|null};
  const [profile, setProfile] = useState<Contact & {session: typeof session}>();
  useEffect(() => {
    if (!enabled || !session) return;
    const abort = new AbortController();
    void apiRequest<Contact>("/account/profile", {signal: abort.signal}).then((contact) => {
      if (!abort.signal.aborted) setProfile({session, ...contact});
    }, () => { if (!abort.signal.aborted) setProfile({session, fullName:session.name, email:null, phone:null}); });
    return () => abort.abort();
  }, [enabled, session]);
  const current = profile?.session === session ? profile : undefined;
  return {auth, phoneVerified:Boolean(current?.phone && current.phoneVerifiedAt), emailVerified:Boolean(current?.email && current.emailVerifiedAt), ready: !session || Boolean(current), accountId:current?.id, signedIn: Boolean(session), fullName: current?.fullName ?? session?.name ?? "", email: current?.email ?? "", phone: current?.phone ?? ""};
}
