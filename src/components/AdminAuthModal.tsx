import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import type { AdminAuthStatus } from '../types';
import { fetchAdminAuthStatus, loginAdmin, setupAdminPassword } from '../utils/api';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
}) => {
  const [status, setStatus] = useState<AdminAuthStatus | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPassword('');
    setConfirmPassword('');
    setError(null);
    fetchAdminAuthStatus()
      .then((res) => setStatus(res))
      .catch(() => setError('No se pudo verificar el estado de acceso administrativo.'));
  }, [isOpen]);

  if (!isOpen) return null;

  const isFirstRunSetup = status !== null && !status.configured;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.trim().length < 4) {
      setError('Ingresa una clave de al menos 4 caracteres.');
      return;
    }

    if (isFirstRunSetup && password !== confirmPassword) {
      setError('Las claves ingresadas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const res = isFirstRunSetup
        ? await setupAdminPassword(password.trim())
        : await loginAdmin(password.trim());
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/75 backdrop-blur-xs p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-[#FAF7F2] border border-[#E8DCCF] shadow-2xl overflow-hidden animate-subtle-reveal">
        <div className="bg-[#111111] text-[#FAF7F2] px-6 py-5 flex items-center justify-between border-b border-[#C8A96B]/30">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full border border-[#C8A96B]/60 flex items-center justify-center text-[#C8A96B]">
              {isFirstRunSetup ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h2 id="admin-auth-title" className="font-display text-lg font-semibold leading-tight">
                {isFirstRunSetup ? 'Configurar Modo Administrador' : 'Modo Administrador DG'}
              </h2>
              <p className="text-[11px] text-[#C8A96B]">
                Acceso privado de inventario, analítica y Shopify
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Cerrar acceso administrador"
            onClick={onClose}
            className="text-[#FAF7F2]/60 hover:text-white p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {status === null ? (
            <p className="text-sm text-[#111111]/65 py-4 text-center">
              Verificando configuración de seguridad...
            </p>
          ) : (
            <>
              {isFirstRunSetup ? (
                <p className="text-xs text-[#111111]/75 leading-relaxed bg-[#F5EFE7] border border-[#E8DCCF] rounded-lg p-3.5">
                  Primera vez ingresando. Crea tu clave privada de administrador para proteger el
                  inventario y los reportes. Tus clientes nunca verán esta pantalla ni se les pedirá
                  contraseña.
                </p>
              ) : (
                <p className="text-xs text-[#111111]/70">
                  Ingresa tu clave de administrador para gestionar el inventario de Diseños
                  Guillermo.
                </p>
              )}

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-[#111111]/80 mb-1.5"
                >
                  {isFirstRunSetup ? 'Nueva clave de administrador' : 'Clave de administrador'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#9C6B43] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-password"
                    type="password"
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>
              </div>

              {isFirstRunSetup && (
                <div>
                  <label
                    htmlFor="admin-password-confirm"
                    className="block text-xs font-semibold text-[#111111]/80 mb-1.5"
                  >
                    Confirmar clave
                  </label>
                  <input
                    id="admin-password-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repite tu clave"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#E8DCCF] bg-white focus:outline-none focus:border-[#9C6B43]"
                  />
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
                >
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-semibold text-[#111111]/70 hover:text-[#111111]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 rounded-lg bg-[#111111] hover:bg-[#2a241f] disabled:opacity-60 text-[#FAF7F2] text-xs font-semibold transition-colors"
                >
                  {loading
                    ? 'Verificando...'
                    : isFirstRunSetup
                    ? 'Guardar clave e ingresar'
                    : 'Ingresar al panel'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
