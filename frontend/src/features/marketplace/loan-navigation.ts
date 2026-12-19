export function scrollToLoanSection(id:string) {
  const section=document.getElementById(id);if(!section)return false;
  const header=document.querySelector<HTMLElement>(".market-header")?.offsetHeight??0;
  const nav=document.querySelector<HTMLElement>('[aria-label="Home loan sections"]')?.offsetHeight??0;
  window.scrollTo({top:Math.max(0,window.scrollY+section.getBoundingClientRect().top-header-nav-12),behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"});
  return true;
}
