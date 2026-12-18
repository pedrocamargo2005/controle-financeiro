import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './componentes/Layout';
import { ToastProvider } from './componentes/Toast';
import { AuthProvider, useAuth } from './lib/auth';
import { DadosProvider } from './lib/dados';
import { Configuracoes } from './paginas/Configuracoes';
import { Despesas } from './paginas/Despesas';
import { Login } from './paginas/Login';
import { ObraDetalhe, Obras } from './paginas/Obras';
import { Painel } from './paginas/Painel';
import { Revisao } from './paginas/Revisao';
import { WhatsApp } from './paginas/WhatsApp';

/** Rotas internas: exigem login E cadastro ativo na tabela de membros */
function AreaRestrita() {
  const { sessao, membro, carregando } = useAuth();
  if (carregando) return <div className="carregando">Carregando…</div>;
  if (!sessao || !membro) return <Navigate to="/login" replace />;
  return <DadosProvider><Layout /></DadosProvider>;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<AreaRestrita />}>
              <Route index element={<Painel />} />
              <Route path="despesas" element={<Despesas />} />
              <Route path="revisao" element={<Revisao />} />
              <Route path="obras" element={<Obras />} />
              <Route path="obras/:id" element={<ObraDetalhe />} />
              <Route path="whatsapp" element={<WhatsApp />} />
              <Route path="configuracoes" element={<Configuracoes />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
