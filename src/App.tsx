import { createHashRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router'
import { Shell } from './components/Shell'
import type { Permission } from './data/contract'
import { useRepo } from './data/repo'
import { Cadastros } from './pages/Cadastros'
import { Codigos } from './pages/Codigos'
import { CompraDetalhe } from './pages/CompraDetalhe'
import { CompraNova } from './pages/CompraNova'
import { Compras } from './pages/Compras'
import { Devolver } from './pages/Devolver'
import { Entrar } from './pages/Entrar'
import { Estoque } from './pages/Estoque'
import { Etiquetas } from './pages/Etiquetas'
import { Frasco } from './pages/Frasco'
import { Guardar } from './pages/Guardar'
import { Historico } from './pages/Historico'
import { Inicio } from './pages/Inicio'
import { Insumos } from './pages/Insumos'
import { Inventario } from './pages/Inventario'
import { Perfumes } from './pages/Perfumes'
import { Pessoas } from './pages/Pessoas'
import { Relatorios } from './pages/Relatorios'
import { Retirar } from './pages/Retirar'

/** O mapa virou uma janela dentro do Estoque: links e leituras antigas continuam funcionando. */
function MapaLegado() {
  const { search } = useLocation()
  const q = new URLSearchParams(search)
  const perfume = q.get('perfume')
  if (perfume) {
    q.delete('perfume')
    q.set('mapaPerfume', perfume)
  }
  const qs = q.toString()
  return <Navigate to={`/estoque${qs ? `?${qs}` : ''}`} replace />
}

/** Tela só para quem tem a permissão; os outros voltam ao início. */
function Need({ perm }: { perm: Permission }) {
  const { can } = useRepo()
  return can(perm) ? <Outlet /> : <Navigate to="/" replace />
}

const router = createHashRouter([
  { path: '/entrar', element: <Entrar /> },
  {
    element: <Shell />,
    children: [
      { path: '/', element: <Inicio /> },
      { path: '/estoque', element: <Estoque /> },
      { path: '/mapa', element: <MapaLegado /> },
      { path: '/codigos', element: <Codigos /> },
      { path: '/insumos', element: <Insumos /> },
      { path: '/frasco/:code', element: <Frasco /> },
      { element: <Need perm="guardar" />, children: [{ path: '/guardar', element: <Guardar /> }] },
      { element: <Need perm="retirar" />, children: [{ path: '/retirar', element: <Retirar /> }] },
      { element: <Need perm="devolver" />, children: [{ path: '/devolver', element: <Devolver /> }] },
      {
        element: <Need perm="compras" />,
        children: [
          { path: '/compras', element: <Compras /> },
          { path: '/compras/nova', element: <CompraNova /> },
          { path: '/compras/:id/editar', element: <CompraNova /> },
          { path: '/compras/:id', element: <CompraDetalhe /> },
          { path: '/etiquetas', element: <Etiquetas /> },
        ],
      },
      { element: <Need perm="inventario" />, children: [{ path: '/inventario', element: <Inventario /> }] },
      {
        element: <Need perm="historico" />,
        children: [
          { path: '/historico', element: <Historico /> },
          { path: '/relatorios', element: <Relatorios /> },
        ],
      },
      {
        element: <Need perm="cadastros" />,
        children: [
          { path: '/perfumes', element: <Perfumes /> },
          { path: '/cadastros', element: <Cadastros /> },
        ],
      },
      { element: <Need perm="gerir_usuarios" />, children: [{ path: '/pessoas', element: <Pessoas /> }] },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

export function App() {
  return <RouterProvider router={router} />
}
