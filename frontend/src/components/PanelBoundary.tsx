import { Component, type ReactNode } from 'react';

/**
 * Se o painel lateral quebrar, só ele mostra o aviso: o mapa e o resto da página continuam.
 * `resetKey` (o ativo aberto) limpa o erro ao trocar de ativo.
 */
export class PanelBoundary extends Component<{ children: ReactNode; fallback: ReactNode; resetKey: string }, { failedFor: string | null }> {
  state = { failedFor: null as string | null };

  static getDerivedStateFromError() {
    return { failedFor: '__pending__' };
  }

  componentDidCatch(error: unknown) {
    this.setState({ failedFor: this.props.resetKey });
    console.error('Painel lateral:', error);
  }

  render() {
    const { failedFor } = this.state;
    if (failedFor === '__pending__' || failedFor === this.props.resetKey) return this.props.fallback;
    return this.props.children;
  }
}
