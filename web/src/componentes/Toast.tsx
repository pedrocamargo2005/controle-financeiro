import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Aviso = { id: number; texto: string; erro?: boolean };
const Ctx = createContext<(texto: string, erro?: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const mostrar = useCallback((texto: string, erro = false) => {
    const id = Date.now() + Math.random();
    setAvisos((a) => [...a, { id, texto, erro }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), erro ? 7000 : 3500);
  }, []);
  return (
    <Ctx.Provider value={mostrar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {avisos.map((a) => <div key={a.id} className={`toast${a.erro ? ' erro' : ''}`}>{a.texto}</div>)}
      </div>
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);
