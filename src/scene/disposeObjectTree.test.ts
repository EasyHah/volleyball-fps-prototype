import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, test, vi } from 'vitest';

import { disposeObjectTree } from './disposeObjectTree';

describe('disposeObjectTree', () => {
  test('disposes every geometry and each shared material once', () => {
    const root = new Group();
    const sharedMaterial = new MeshBasicMaterial();
    const firstGeometry = new BoxGeometry();
    const secondGeometry = new BoxGeometry();
    const firstDisposed = vi.fn();
    const secondDisposed = vi.fn();
    const materialDisposed = vi.fn();

    firstGeometry.addEventListener('dispose', firstDisposed);
    secondGeometry.addEventListener('dispose', secondDisposed);
    sharedMaterial.addEventListener('dispose', materialDisposed);
    root.add(
      new Mesh(firstGeometry, sharedMaterial),
      new Mesh(secondGeometry, sharedMaterial)
    );

    disposeObjectTree(root);

    expect(firstDisposed).toHaveBeenCalledOnce();
    expect(secondDisposed).toHaveBeenCalledOnce();
    expect(materialDisposed).toHaveBeenCalledOnce();
  });
});
