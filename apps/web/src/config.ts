export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export const INSTALL_GATE_DISABLED = import.meta.env.VITE_DISABLE_INSTALL_GATE === 'true';

export const SIGNUP_DISABLED = import.meta.env.DISABLE_SIGNUP !== 'false';
