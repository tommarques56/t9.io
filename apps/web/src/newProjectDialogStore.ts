import { create } from "zustand";

export const useNewProjectDialogStore = create<{
  open: boolean;
  authOpen: boolean;
  openDialog: () => void;
  closeDialog: () => void;
  openAuth: () => void;
  closeAuth: () => void;
}>((set) => ({
  open: false,
  authOpen: false,
  openDialog: () => set({ open: true }),
  closeDialog: () => set({ open: false }),
  openAuth: () => set({ authOpen: true, open: false }),
  closeAuth: () => set({ authOpen: false }),
}));

export function openNewProjectDialog() {
  useNewProjectDialogStore.getState().openDialog();
}
