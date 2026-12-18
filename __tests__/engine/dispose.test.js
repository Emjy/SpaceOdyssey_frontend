import * as THREE from 'three';
import { disposeObject3D } from '../../engine/utils/dispose';

test('libère géométries et matériaux une seule fois et garde les textures partagées', () => {
    const geometry = new THREE.SphereGeometry(1);
    const shared = new THREE.Texture();
    shared.userData.shared = true;
    const own = new THREE.Texture();
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: shared })));
    group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: own })));
    const geoSpy = jest.spyOn(geometry, 'dispose');
    const sharedSpy = jest.spyOn(shared, 'dispose');
    const ownSpy = jest.spyOn(own, 'dispose');
    disposeObject3D(group);
    expect(geoSpy).toHaveBeenCalledTimes(1);
    expect(sharedSpy).not.toHaveBeenCalled();
    expect(ownSpy).toHaveBeenCalledTimes(1);
});
