// Libère la mémoire GPU d'un sous-graphe (géométries, matériaux, textures).
// Les textures marquées userData.shared (réutilisées ailleurs) sont conservées.
export function disposeObject3D(root) {
    if (!root) return;
    const seen = new Set();
    root.traverse((obj) => {
        if (obj.geometry && !seen.has(obj.geometry)) {
            seen.add(obj.geometry);
            obj.geometry.dispose();
        }
        const materials = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
        materials.forEach((mat) => {
            if (seen.has(mat)) return;
            seen.add(mat);
            Object.values(mat).forEach((value) => {
                if (value?.isTexture && !value.userData?.shared && !seen.has(value)) {
                    seen.add(value);
                    value.dispose();
                }
            });
            if (mat.uniforms) {
                Object.values(mat.uniforms).forEach(({ value }) => {
                    if (value?.isTexture && !value.userData?.shared && !seen.has(value)) {
                        seen.add(value);
                        value.dispose();
                    }
                });
            }
            mat.dispose();
        });
    });
}
