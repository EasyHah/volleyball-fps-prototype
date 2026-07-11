import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  GridHelper,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3
} from 'three';

const COURT_CENTER_Z = -4;
const COURT_WIDTH = 9;
const COURT_LENGTH = 18;
const NET_HEIGHT = 2.43;

const createFloor = (): Group => {
  const floorGroup = new Group();

  const floor = new Mesh(
    new PlaneGeometry(12, COURT_LENGTH),
    new MeshStandardMaterial({
      color: 0x2d8f50,
      roughness: 0.85
    })
  );
  floor.name = 'CourtFloor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = COURT_CENTER_Z;

  const grid = new GridHelper(12, 12, 0xdce8ed, 0x6aa477);
  grid.name = 'CourtGrid';
  grid.position.set(0, 0.012, COURT_CENTER_Z);

  floorGroup.add(floor, grid);
  return floorGroup;
};

const createCourtLines = (): LineSegments => {
  const halfWidth = COURT_WIDTH / 2;
  const nearZ = COURT_CENTER_Z + COURT_LENGTH / 2;
  const farZ = COURT_CENTER_Z - COURT_LENGTH / 2;
  const points = [
    new Vector3(-halfWidth, 0, nearZ), new Vector3(halfWidth, 0, nearZ),
    new Vector3(halfWidth, 0, nearZ), new Vector3(halfWidth, 0, farZ),
    new Vector3(halfWidth, 0, farZ), new Vector3(-halfWidth, 0, farZ),
    new Vector3(-halfWidth, 0, farZ), new Vector3(-halfWidth, 0, nearZ),
    new Vector3(-halfWidth, 0, COURT_CENTER_Z), new Vector3(halfWidth, 0, COURT_CENTER_Z),
    new Vector3(-halfWidth, 0, COURT_CENTER_Z + 3), new Vector3(halfWidth, 0, COURT_CENTER_Z + 3),
    new Vector3(-halfWidth, 0, COURT_CENTER_Z - 3), new Vector3(halfWidth, 0, COURT_CENTER_Z - 3)
  ];

  const lines = new LineSegments(
    new BufferGeometry().setFromPoints(points),
    new LineBasicMaterial({ color: 0xffffff })
  );
  lines.name = 'CourtBoundaryLines';
  lines.position.y = 0.018;
  return lines;
};

const createNet = (): Group => {
  const net = new Group();
  net.name = 'VolleyballNet';
  net.position.z = COURT_CENTER_Z;
  net.userData.collidable = false;

  const postGeometry = new BoxGeometry(0.09, NET_HEIGHT + 0.25, 0.09);
  const postMaterial = new MeshStandardMaterial({ color: 0x263746, roughness: 0.72 });
  const leftPost = new Mesh(postGeometry, postMaterial);
  leftPost.position.set(-4.75, (NET_HEIGHT + 0.25) / 2, 0);
  const rightPost = leftPost.clone();
  rightPost.position.x = 4.75;

  const netMesh = new Mesh(
    new PlaneGeometry(COURT_WIDTH, 1, 18, 4),
    new MeshBasicMaterial({
      color: 0xf6fbff,
      opacity: 0.28,
      transparent: true,
      wireframe: true,
      side: DoubleSide
    })
  );
  netMesh.name = 'NetMesh';
  netMesh.position.y = NET_HEIGHT - 0.5;

  const topTape = new Mesh(
    new BoxGeometry(COURT_WIDTH + 0.16, 0.06, 0.055),
    new MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 })
  );
  topTape.name = 'NetTopTape';
  topTape.position.y = NET_HEIGHT;

  net.add(leftPost, rightPost, netMesh, topTape);
  return net;
};

export const createCourtEnvironment = (): Group => {
  const environment = new Group();
  environment.name = 'CourtEnvironment';
  environment.userData.collidable = false;

  const hemisphereLight = new HemisphereLight(0x87ceeb, 0x3f6f45, 0.42);
  hemisphereLight.name = 'CourtHemisphereLight';

  environment.add(createFloor(), createCourtLines(), createNet(), hemisphereLight);
  return environment;
};
