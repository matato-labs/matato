import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render } from '@testing-library/react';
function routeContext(node: ReactNode, route: string, path: string) {
  return (
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path={path} element={node} />
      </Routes>
    </MemoryRouter>
  );
}

export function renderUi(node: ReactNode, route = '/', path = '*') {
  return render(routeContext(node, route, path));
}

// Preserve ID relationships while removing React's process-wide root counter.
export function markup(node: Element | string): string {
  const html = typeof node === 'string' ? node : node.outerHTML;
  const ids = new Map<string, string>();
  return html.replace(/_[rR]_[\w-]+?_/g, (id) => {
    if (!ids.has(id)) ids.set(id, `_react-${ids.size + 1}_`);
    return ids.get(id)!;
  });
}

export function staticUi(node: ReactNode): string {
  return markup(renderToStaticMarkup(routeContext(node, '/', '*')));
}
