import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Toaster } from "sonner";

import { AuthProvider } from "./contexts/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/Layout";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Clients from "./pages/Clients";
import QuoteForm from "./pages/QuoteForm";
import QuotesList from "./pages/QuotesList";
import QuotePreview from "./pages/QuotePreview";
import Users from "./pages/Users";
import PublicQuote from "./pages/PublicQuote";

const withLayout = (node) => (
  <ProtectedRoute><Layout>{node}</Layout></ProtectedRoute>
);

function App() {
  return (
    <div className="App">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/p/:token" element={<PublicQuote />} />
            <Route path="/" element={withLayout(<Dashboard />)} />
            <Route path="/clientes" element={withLayout(<Clients />)} />
            <Route path="/presupuestos" element={withLayout(<QuotesList />)} />
            <Route path="/presupuestos/nuevo" element={withLayout(<QuoteForm />)} />
            <Route path="/presupuestos/:id/editar" element={withLayout(<QuoteForm />)} />
            <Route
              path="/presupuestos/:id/preview"
              element={<ProtectedRoute><QuotePreview /></ProtectedRoute>}
            />
            <Route
              path="/usuarios"
              element={<ProtectedRoute adminOnly><Layout><Users /></Layout></ProtectedRoute>}
            />
          </Routes>
        </BrowserRouter>
        <Toaster theme="dark" position="top-right" richColors />
      </AuthProvider>
    </div>
  );
}

export default App;
