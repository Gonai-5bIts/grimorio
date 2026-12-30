import { create } from 'zustand';
import type { Id } from '../db/types';
import type { ImportChoice, ImportItem, ImportReport } from '../db/io';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface Toast { id: number; text: string; tone: 'ok' | 'error' | 'info'; action?: { label: string; run: () => void } }
interface ConfirmReq { title: string; message: string; confirmLabel: string; danger: boolean; resolve: (ok: boolean) => void }

interface UI {
  /** pilha do painel lateral: permite navegar de um elemento a outro e voltar */
  drawer: Id[];
  openEntity: (id: Id, replace?: boolean) => void;
  drawerBack: () => void;
  closeDrawer: () => void;
  saveState: SaveState;
  setSaveState: (s: SaveState) => void;
  /** sobe a cada desfazer/refazer: os campos de texto voltam a mostrar o que está gravado */
  restored: number;
  markRestored: () => void;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone'], action?: Toast['action']) => void;
  dismissToast: (id: number) => void;
  confirmReq: ConfirmReq | null;
  confirm: (o: { title: string; message: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>;
  /** resultado da última importação, enquanto a janela dele está aberta */
  importReport: (ImportReport & { undo?: () => void }) | null;
  setImportReport: (r: UI['importReport']) => void;
  /** um arquivo está sendo lido ou gravado: outro espera a vez */
  importing: boolean;
  /** o arquivo traz campanhas que já existem aqui: a janela pergunta o que fazer com cada uma */
  importAsk: { seq: number; items: ImportItem[]; resolve: (c: ImportChoice[] | null) => void } | null;
  askImport: (items: ImportItem[]) => Promise<ImportChoice[] | null>;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
}

let toastSeq = 0;

export const useUI = create<UI>((set, get) => ({
  drawer: [],
  openEntity: (id, replace) =>
    set((s) => {
      if (s.drawer[s.drawer.length - 1] === id) return s;
      if (replace || !s.drawer.length) return { drawer: [id] };
      return { drawer: [...s.drawer.filter((x) => x !== id), id].slice(-12) };
    }),
  drawerBack: () => set((s) => ({ drawer: s.drawer.slice(0, -1) })),
  closeDrawer: () => set({ drawer: [] }),
  saveState: 'idle',
  setSaveState: (saveState) => set((s) => (s.saveState === saveState ? s : { saveState })), // sem mudança, ninguém é avisado: roda a cada letra digitada
  restored: 0,
  markRestored: () => set((s) => ({ restored: s.restored + 1 })),
  toasts: [],
  toast: (text, tone = 'ok', action) => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts, { id, text, tone, action }] }));
    setTimeout(() => get().dismissToast(id), tone === 'error' || action ? 7000 : Math.max(3800, text.length * 50)) /* texto comprido fica mais, para dar tempo de ler */;
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  confirmReq: null,
  confirm: ({ title, message, confirmLabel = 'Confirmar', danger = false }) =>
    new Promise<boolean>((resolve) =>
      set({ confirmReq: { title, message, confirmLabel, danger, resolve: (ok) => { set({ confirmReq: null }); resolve(ok); } } })),
  importReport: null,
  setImportReport: (importReport) => set({ importReport }),
  importing: false,
  importAsk: null,
  askImport: (items) => new Promise((resolve) => {
    get().importAsk?.resolve(null); // um arquivo por vez
    set({ importAsk: { seq: ++toastSeq, items, resolve: (c) => { set({ importAsk: null }); resolve(c); } } });
  }),
  sidebarOpen: false,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
}));
