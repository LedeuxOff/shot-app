import { createContext, useContext } from 'react';

export const ShellContext = createContext<{ openDrawer: () => void }>({ openDrawer: () => {} });
export const useShell = () => useContext(ShellContext);
