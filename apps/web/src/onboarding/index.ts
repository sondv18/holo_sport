// SPDX-License-Identifier: GPL-3.0-or-later
// Module Hướng dẫn / Product Tour (độc lập, chép được sang app HOLO khác). Xem docs/onboarding.md.
export { OnboardingProvider } from './Provider.tsx';
export { HelpButton as TourHelpButton, OnboardingChecklist, OnboardingSettingsCard, GuidePage } from './components.tsx';
export { useOnboarding } from './context.ts';
export { GUIDE_ROUTE } from './adapter.ts';
