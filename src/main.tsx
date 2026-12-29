import './estilos.css';
import { render } from 'preact';
import { iniciar } from './datos/tienda';
import { App } from './app';

const raiz = document.getElementById('app')!;

iniciar().then(
  () => render(<App />, raiz),
  (error: unknown) => {
    console.error(error);
    const nueva = (error as DOMException)?.name === 'VersionError';
    render(
      <main class="pantalla fallo">
        <h1>No se pudieron abrir tus datos</h1>
        <p>{nueva ? 'Los datos son de una versión más nueva de la app. Cierra MisGastos por completo y ábrela con internet para actualizarla.' : 'Siguen guardados en el iPhone. Cierra MisGastos por completo y vuelve a abrirla. Si estás en navegación privada, usa una ventana normal.'}</p>
        <button type="button" class="boton principal" onClick={() => location.reload()}>Reintentar</button>
      </main>, raiz);
  },
);
