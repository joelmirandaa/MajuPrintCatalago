// Encerra a sessão do painel no servidor e volta para a tela de login.
import { authAdmin } from '../api';

export async function sairDoPainel() {
  try {
    await authAdmin.sair();
  } finally {
    window.location.assign('/admin/entrar');
  }
}
