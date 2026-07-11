import type { BufferGeometry, Material, Object3D } from 'three';

type DisposableObject = Object3D & {
  geometry?: BufferGeometry;
  material?: Material | Material[];
};

export const disposeObjectTree = (root: Object3D): void => {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();

  root.traverse((object) => {
    const disposable = object as DisposableObject;
    if (disposable.geometry) {
      geometries.add(disposable.geometry);
    }

    const objectMaterials = disposable.material
      ? Array.isArray(disposable.material) ? disposable.material : [disposable.material]
      : [];
    objectMaterials.forEach((material) => materials.add(material));
  });

  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
};
