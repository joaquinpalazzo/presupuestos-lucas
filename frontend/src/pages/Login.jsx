import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { LUVA_LOGO } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

export default function Login() {
  const { user, login, checking } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  if (checking) return null;
  if (user) return <Navigate to="/" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await login(email.trim(), password);
    setLoading(false);
    if (res.ok) navigate("/");
    else setError(res.error);
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-6 relative"
      style={{
        backgroundImage:
          "url('https://images.unsplash.com/photo-1597773150796-e5c14ebecbf5?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2NzB8MHwxfHNlYXJjaHwxfHxkYXJrJTIwYWJzdHJhY3R8ZW58MHx8fGJsdWV8MTc3Njc3ODAyNnww&ixlib=rb-4.1.0&q=85')",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
      data-testid="login-page"
    >
      <div className="absolute inset-0 bg-[#0B1120]/85" />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-md bg-[#131B2F]/95 border border-slate-800 rounded-xl p-8 backdrop-blur-xl"
        data-testid="login-form"
      >
        <div className="flex flex-col items-center mb-8">
          <img src={LUVA_LOGO} alt="LUVA" className="h-16 w-16 object-contain mb-3" />
          <h1 className="font-display text-2xl">Presupuestos LUVA</h1>
          <p className="text-xs text-slate-500 tracking-[0.22em] uppercase mt-1">Acceso al sistema</p>
        </div>

        <div className="space-y-4">
          <div>
            <Label htmlFor="email" className="text-slate-300 text-xs uppercase tracking-widest">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              required
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 bg-[#0B1120] border-slate-700 focus-visible:ring-blue-500"
              placeholder="admin@luva.com.ar"
              data-testid="login-email-input"
            />
          </div>
          <div>
            <Label htmlFor="password" className="text-slate-300 text-xs uppercase tracking-widest">Contraseña</Label>
            <Input
              id="password"
              type="password"
              value={password}
              required
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 bg-[#0B1120] border-slate-700 focus-visible:ring-blue-500"
              data-testid="login-password-input"
            />
          </div>

          {error && (
            <div className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded px-3 py-2" data-testid="login-error">
              {error}
            </div>
          )}

          <Button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white"
            data-testid="login-submit-button"
          >
            {loading ? "Ingresando…" : "Iniciar sesión"}
          </Button>
        </div>

        <p className="text-[11px] text-slate-500 text-center mt-6">
          © {new Date().getFullYear()} LUVA · Acceso restringido
        </p>
      </form>
    </div>
  );
}
