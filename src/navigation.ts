let guard: (() => boolean) | null = null;

export function registerNavigationGuard(check: () => boolean) {
  guard = check;
  return () => { if (guard === check) guard = null; };
}

export function allowNavigation() { return guard ? guard() : true; }
