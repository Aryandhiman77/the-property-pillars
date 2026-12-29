"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import MuiButton from "@mui/material/Button";

import {FreeBadge} from "@/components/ui/free-badge";
import Link from "next/link";
import Image from "next/image";
import {usePathname} from "next/navigation";
import { ArrowRight, ArrowUpRight, BrickWall, ChartNoAxesCombined, ChevronDown, CircleCheck, Menu, House, HardHat, SquarePlus, UsersRound, KeyRound, Building2, ClipboardList, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useId } from "react";

import { useTranslations } from "next-intl";
import {usePostingAction} from "./posting-action";
import { useSiteLocation } from "@/features/location/site-location";
import type { AppLocale } from "@/i18n/config";
import { audienceMenus, type AudienceMenu } from "./audience-menus";
import ui from "./audience-menu.module.css";
import sidebarStyles from "./sidebar-navigation.module.css";
import {MarketSidebar} from "./market-sidebar";
import {SidebarAccount, SidebarAccountActions} from "./sidebar-account";
import {mobileAccountMenuEvent} from "@/features/auth/marketplace-session";
import {marketplaceMainLinks} from "@/config/marketplace-navigation";

function Destination({link, close}: {link: {href: string; label: string}; close: () => void}) {
  return link.href === "#loan-enquiry" ? <a href={link.href} aria-haspopup="dialog" onClick={close}>{link.label}</a> :
    <Link href={link.href} onClick={close}>{link.label} {link.href.endsWith("/post-property") && <FreeBadge />}</Link>;
}

function MenuPanel({ menu, close }: { menu: AudienceMenu; close: () => void }) {
  const [current, setCurrent] = useState(0);
  const panelId = useId();
  const active = menu.categories[current] ?? menu.categories[0];
  return (
    <div className={ui.panel}>
      <div className={ui.categories}>
        {menu.categories.map((category, index) => (
          <MuiButton
            type="button"
            key={category.label}
            aria-pressed={current === index}
            aria-controls={panelId}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") setCurrent(index);
            }}
            onFocus={() => setCurrent(index)}
            onClick={() => setCurrent(index)}
          >
            {category.label}
          </MuiButton>
        ))}
      </div>
      <div className={ui.columns} id={panelId}>
        {active.columns.map((col) => (
          <section key={col.label}>
            <h2>{col.label}</h2>
            {col.links.map((link) => (
              <Destination key={link.href} link={link} close={close} />
            ))}
          </section>
        ))}
      </div>
      {menu.feature.links ? (
        <aside className={ui.insights}>
          <Link href={menu.feature.link.href} onClick={close}>
            <ChartNoAxesCombined size={28} />
            <strong>{menu.feature.title}</strong>
            <ArrowUpRight size={17} />
          </Link>
          {menu.feature.links.map((link) => (
            <Link key={link.href} href={link.href} onClick={close}>
              <CircleCheck size={15} />
              {link.label}
            </Link>
          ))}
        </aside>
      ) : (
        menu.feature.image && (
          <Link className={ui.offer} href={menu.feature.link.href} onClick={close}>
            <Image alt="" src={menu.feature.image} width={290} height={155} sizes="240px" />
            <strong>{menu.feature.title}</strong>
            <span>
              {menu.feature.link.label} {menu.feature.link.href.endsWith("/post-property") && <FreeBadge />} <ArrowRight aria-hidden="true" size={16} />
            </span>
          </Link>
        )
      )}
    </div>
  );
}

export function MarketplaceNavigation({ locale, compact = false }: { locale: AppLocale; compact?: boolean }) {
  const posting = usePostingAction(locale);
  const t = useTranslations("Site");
  const articles = useTranslations("Articles");
  const pathname = usePathname();
  const audienceIcons = [UsersRound, KeyRound, House, Building2];
  const { place } = useSiteLocation();
  const menus = audienceMenus(locale, t, articles("title"), place?.city, place?.countryCode);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [sidebar, setSidebar] = useState(false);
  const [mobileAudience, setMobileAudience] = useState<number | null>(null);
  const selectedAudience = mobileAudience === null ? null : menus[mobileAudience];

  const root = useRef<HTMLDivElement>(null);
  const openedByPointer = useRef<HTMLDetailsElement | null>(null);
  const hoverClose = useRef<number | undefined>(undefined);

  useEffect(() => {
    const openAccount = () => {setMobileAudience(null); setSidebar(true);};
    window.addEventListener(mobileAccountMenuEvent, openAccount);
    return () => window.removeEventListener(mobileAccountMenuEvent, openAccount);
  }, []);

  useEffect(() => {
    const header = root.current?.closest("header");
    const market = header?.closest<HTMLElement>(".market");
    if (!header || !market) return;
    const update = () => market.style.setProperty("--market-header-height", header.offsetHeight + "px");
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!sidebar) return;
    const desktop = window.matchMedia("(min-width: 801px)");
    const closeOnDesktop = () => { if (desktop.matches) setSidebar(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [sidebar]);

  const closeMenus = useCallback(() => {
    window.clearTimeout(hoverClose.current);
    openedByPointer.current = null;
    root.current?.querySelectorAll("details[open]").forEach((item) => item.removeAttribute("open"));
  }, []);

  useEffect(() => {
    closeMenus();
    setSidebar(false);
  }, [pathname, closeMenus]);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        closeMenus();
      }
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      window.clearTimeout(hoverClose.current);
    };
  }, [closeMenus]);

  return (
    <div
      ref={root}
      className={`market-navigation${compact ? " market-navigation--compact" : ""}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !(event.target instanceof HTMLElement)) return;
        const menu = event.target.closest<HTMLDetailsElement>("details[open]");
        if (menu) {
          window.clearTimeout(hoverClose.current);
          openedByPointer.current = null;
          menu.open = false;
          menu.querySelector("summary")?.focus();
        }
      }}
    >
      <nav className="market-nav-links" aria-label="Main navigation">
        {menus.map((menu) => (
          <details
            className="market-nav-dropdown"
            name="marketplace-header-menus"
            key={menu.label}
            onToggle={event => {
              const open = event.currentTarget.open;
              setOpenMenu(current => open ? menu.label : current === menu.label ? null : current);
            }}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") window.clearTimeout(hoverClose.current);
            }}
            onPointerLeave={(event) => {
              const menu = event.currentTarget;
              if (event.pointerType !== "mouse" || openedByPointer.current !== menu) return;
              hoverClose.current = window.setTimeout(() => {
                if (
                  openedByPointer.current !== menu ||
                  menu.querySelector(".market-mega-panel")?.contains(document.activeElement)
                )
                  return;
                menu.open = false;
                openedByPointer.current = null;
              }, 180);
            }}
          >
            <summary
              onPointerEnter={(event) => {
                if (event.pointerType !== "mouse") return;
                const menu = event.currentTarget.closest("details");
                if (menu && !menu.open) {
                  openedByPointer.current = menu;
                  menu.open = true;
                }
              }}
              onClick={(event) => {
                const menu = openedByPointer.current;
                if (event.detail > 0 && menu?.open && menu === event.currentTarget.parentElement) event.preventDefault();
                openedByPointer.current = null;
              }}
            >
              {menu.label}
              <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <div className="market-mega-panel" data-motion="popover">
              {openMenu === menu.label && <MenuPanel menu={menu} close={closeMenus} />}
            </div>
          </details>
        ))}
      </nav>
      <button type="button" className="market-mobile-menu" aria-label={t("quickLinks")} aria-haspopup="dialog" aria-expanded={sidebar} onClick={() => setSidebar(true)}>
        <Menu size={22} aria-hidden="true" />
      </button>
      {sidebar && <MarketSidebar compact label={selectedAudience?.label || t("quickLinks")} closeLabel={t("close")} back={selectedAudience ? () => setMobileAudience(null) : undefined} close={() => setSidebar(false)}>
        <SidebarAccount locale={locale} close={() => setSidebar(false)} />
        <nav key={mobileAudience ?? "root"} className={`${sidebarStyles.navigation} ${ui.navigationStep}`} aria-label={selectedAudience?.label || t("quickLinks")}>
          {!selectedAudience ? <>
            <div className={sidebarStyles.grid}>
              <Link className={sidebarStyles.tile} href={`${localePrefix(locale)}/properties`} onClick={() => setSidebar(false)}>
                <span className={sidebarStyles.icon}><House aria-hidden="true"/></span><span>{t("properties")}</span><ChevronRight aria-hidden="true"/>
              </Link>
              <Link className={sidebarStyles.tile} data-tone="gold" href={`${localePrefix(locale)}/materials`} onClick={() => setSidebar(false)}>
                <span className={sidebarStyles.icon}><BrickWall aria-hidden="true"/></span><span>{t("buildingMaterials")}</span><ChevronRight aria-hidden="true"/>
              </Link>
              <Link className={sidebarStyles.tile} data-tone="orange" href={`${localePrefix(locale)}/professionals`} onClick={() => setSidebar(false)}>
                <span className={sidebarStyles.icon}><HardHat aria-hidden="true"/></span><span>{t("professionals")}</span><ChevronRight aria-hidden="true"/>
              </Link>
              <Link className={sidebarStyles.tile} href={posting.href} onClick={() => setSidebar(false)}>
                <span className={sidebarStyles.icon}><SquarePlus aria-hidden="true"/></span><span>{posting.label}{posting.free && <FreeBadge />}</span><ChevronRight aria-hidden="true"/>
              </Link>
            </div>
            <div className={sidebarStyles.destinations} aria-label="Marketplace destinations">
              {marketplaceMainLinks(locale,t,articles("title")).filter(link=>!["/materials","/professionals"].some(path=>link.href===localePrefix(locale)+path)).map(link=>
                <Link key={link.href} className={sidebarStyles.row} href={link.href} onClick={()=>setSidebar(false)}><span>{link.label}</span><ChevronRight aria-hidden="true"/></Link>)}
            </div>
            <a className={sidebarStyles.loanBanner} href="#loan-enquiry" aria-haspopup="dialog" onClick={() => setSidebar(false)}>
              <ClipboardList aria-hidden="true"/><span>{t("loanEnquiry")}</span><ArrowRight aria-hidden="true"/>
            </a>
            <div className={`${sidebarStyles.grid} ${sidebarStyles.audiences}`} role="group" aria-label="Browse by audience">
              {menus.map((menu, index) => {
                const Icon = audienceIcons[index];
                return <button className={sidebarStyles.tile} key={menu.label} type="button" onClick={() => setMobileAudience(index)}>
                  <span className={sidebarStyles.icon}><Icon aria-hidden="true"/></span><span>{menu.label}</span><ChevronRight aria-hidden="true"/>
                </button>;
              })}
            </div>
            <SidebarAccountActions locale={locale} close={() => setSidebar(false)} />
          </> : <>
            {selectedAudience.categories.map((category, index) => <Link className={sidebarStyles.row} key={category.label}
              href={`${localePrefix(locale)}/browse?` + new URLSearchParams({audience: String(mobileAudience), category: String(index), ...(place?.city ? {city: place.city} : {}), ...(place?.countryCode ? {country: place.countryCode} : {})})} onClick={() => setSidebar(false)}>
              <span className={sidebarStyles.icon}><Building2 aria-hidden="true"/></span><span>{category.label}</span><ChevronRight aria-hidden="true"/>
            </Link>)}
          </>}
        </nav>
      </MarketSidebar>}
    </div>
  );
}
