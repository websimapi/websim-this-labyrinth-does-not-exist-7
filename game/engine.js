import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

let camera, scene, renderer, controls;
let raycaster, moveForward, moveBackward, moveLeft, moveRight;
let prevTime = performance.now();
let velocity = new THREE.Vector3();
let direction = new THREE.Vector3();
let roomConnection;
let currentLabyrinth = null;
let playerPositions = {};
let currentMazeData = null;
let wallTexture = null;
let moveSpeed = 5.0;

const playerHeight = 2;
const wallHeight = 5;
const cellSize = 10;
const playerCollisionRadius = 0.5;

// Initialize the game engine
window.initGame = (room) => {
  roomConnection = room;
  initThree();
  initControls();
  initMultiplayer();
  initMobileControls();
  generateRandomMaze(15, 15); // Default maze size
};

// Load a labyrinth from the database
window.loadLabyrinth = async (labyrinth) => {
  currentLabyrinth = labyrinth;
  
  // Load the wall texture
  if (labyrinth.wallTextureUrl) {
    const textureLoader = new THREE.TextureLoader();
    wallTexture = await new Promise((resolve) => {
      textureLoader.load(labyrinth.wallTextureUrl, (texture) => {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(1, 1);
        resolve(texture);
      });
    });
  }
  
  // Generate maze with difficulty settings
  let size = 15;
  switch (labyrinth.difficulty) {
    case 'easy': size = 10; moveSpeed = 7.0; break;
    case 'medium': size = 15; moveSpeed = 5.0; break;
    case 'hard': size = 20; moveSpeed = 4.0; break;
    case 'insane': size = 25; moveSpeed = 3.0; break;
  }
  
  // Generate the maze
  generateRandomMaze(size, size);
  
  // Reset player position to the entrance
  if (camera) {
    const startPosition = findMazeEntrance();
    camera.position.set(startPosition.x, playerHeight, startPosition.z);
    
    // Share the labyrinth loaded event
    roomConnection.send({
      type: "labyrinthLoaded",
      labyrinthId: labyrinth.id,
      playerPosition: {
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z
      }
    });
  }
};

function initThree() {
  // Create scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.fog = new THREE.FogExp2(0x000000, 0.02);
  
  // Create camera
  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.y = playerHeight;
  
  // Create renderer
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.getElementById('game-canvas').appendChild(renderer.domElement);
  
  // Add lighting
  const ambientLight = new THREE.AmbientLight(0x404040);
  scene.add(ambientLight);
  
  const directionalLight = new THREE.DirectionalLight(0xffffff, 0.5);
  directionalLight.position.set(1, 1, 1);
  scene.add(directionalLight);
  
  // Add a point light that follows the player
  const playerLight = new THREE.PointLight(0xffffff, 1, 30);
  playerLight.position.set(0, playerHeight, 0);
  camera.add(playerLight);
  scene.add(camera);
  
  // Add raycaster for collision detection
  raycaster = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 10);
  
  // Handle window resize
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  
  // Start animation loop
  animate();
}

function initControls() {
  // Setup pointer lock controls
  controls = new PointerLockControls(camera, document.body);
  
  // Add event listener for click to start pointer lock
  document.getElementById('game-canvas').addEventListener('click', () => {
    controls.lock();
  });
  
  // Setup movement variables
  moveForward = false;
  moveBackward = false;
  moveLeft = false;
  moveRight = false;
  
  // Add keyboard controls
  const onKeyDown = function(event) {
    switch (event.code) {
      case 'ArrowUp':
      case 'KeyW': moveForward = true; break;
      case 'ArrowLeft':
      case 'KeyA': moveLeft = true; break;
      case 'ArrowDown':
      case 'KeyS': moveBackward = true; break;
      case 'ArrowRight':
      case 'KeyD': moveRight = true; break;
    }
  };
  
  const onKeyUp = function(event) {
    switch (event.code) {
      case 'ArrowUp':
      case 'KeyW': moveForward = false; break;
      case 'ArrowLeft':
      case 'KeyA': moveLeft = false; break;
      case 'ArrowDown':
      case 'KeyS': moveBackward = false; break;
      case 'ArrowRight':
      case 'KeyD': moveRight = false; break;
    }
  };
  
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
}

function initMobileControls() {
  // Get mobile control buttons
  const upBtn = document.getElementById('control-up');
  const downBtn = document.getElementById('control-down');
  const leftBtn = document.getElementById('control-left');
  const rightBtn = document.getElementById('control-right');
  
  // Add touch events for mobile controls
  upBtn.addEventListener('touchstart', () => { moveForward = true; });
  upBtn.addEventListener('touchend', () => { moveForward = false; });
  
  downBtn.addEventListener('touchstart', () => { moveBackward = true; });
  downBtn.addEventListener('touchend', () => { moveBackward = false; });
  
  leftBtn.addEventListener('touchstart', () => { moveLeft = true; });
  leftBtn.addEventListener('touchend', () => { moveLeft = false; });
  
  rightBtn.addEventListener('touchstart', () => { moveRight = true; });
  rightBtn.addEventListener('touchend', () => { moveRight = false; });
  
  // Use mouse events as fallback for testing
  upBtn.addEventListener('mousedown', () => { moveForward = true; });
  upBtn.addEventListener('mouseup', () => { moveForward = false; });
  
  downBtn.addEventListener('mousedown', () => { moveBackward = true; });
  downBtn.addEventListener('mouseup', () => { moveBackward = false; });
  
  leftBtn.addEventListener('mousedown', () => { moveLeft = true; });
  leftBtn.addEventListener('mouseup', () => { moveLeft = false; });
  
  rightBtn.addEventListener('mousedown', () => { moveRight = true; });
  rightBtn.addEventListener('mouseup', () => { moveRight = false; });
}

function initMultiplayer() {
  if (!roomConnection) return;
  
  // Listen for player movements
  roomConnection.onmessage = (event) => {
    const data = event.data;
    
    switch (data.type) {
      case 'playerMove':
        if (data.clientId !== roomConnection.party.client.id) {
          updateOtherPlayerPosition(data.clientId, data.position);
        }
        break;
      case 'labyrinthLoaded':
        if (data.clientId !== roomConnection.party.client.id && 
            (!currentLabyrinth || currentLabyrinth.id !== data.labyrinthId)) {
          // Load the same labyrinth that another player loaded
          const labyrinth = roomConnection.collection('labyrinth').getById(data.labyrinthId);
          if (labyrinth) {
            window.loadLabyrinth(labyrinth);
          }
        }
        break;
    }
  };
  
  // Set up peers subscription to track connected players
  roomConnection.party.subscribe((peers) => {
    for (const clientId in peers) {
      // Initialize player avatars if not already present
      if (!playerPositions[clientId] && clientId !== roomConnection.party.client.id) {
        addPlayerAvatar(clientId, peers[clientId].username);
      }
    }
    
    // Remove disconnected players
    for (const clientId in playerPositions) {
      if (!peers[clientId]) {
        removePlayerAvatar(clientId);
      }
    }
  });
}

function addPlayerAvatar(clientId, username) {
  // Create a simple avatar for other players
  const geometry = new THREE.CylinderGeometry(0.5, 0.5, playerHeight, 16);
  const material = new THREE.MeshLambertMaterial({ color: getRandomColor() });
  const playerMesh = new THREE.Mesh(geometry, material);
  
  // Add player name as floating text
  const textCanvas = document.createElement('canvas');
  const context = textCanvas.getContext('2d');
  textCanvas.width = 256;
  textCanvas.height = 64;
  context.font = '24px Arial';
  context.fillStyle = 'white';
  context.textAlign = 'center';
  context.fillText(username, 128, 24);
  
  const texture = new THREE.CanvasTexture(textCanvas);
  const spriteMaterial = new THREE.SpriteMaterial({ map: texture });
  const sprite = new THREE.Sprite(spriteMaterial);
  sprite.position.y = playerHeight + 1;
  sprite.scale.set(4, 1, 1);
  
  playerMesh.add(sprite);
  scene.add(playerMesh);
  
  // Add point light to player avatar
  const light = new THREE.PointLight(0xffffff, 0.5, 10);
  light.position.y = playerHeight / 2;
  playerMesh.add(light);
  
  playerPositions[clientId] = { mesh: playerMesh, position: new THREE.Vector3() };
}

function removePlayerAvatar(clientId) {
  if (playerPositions[clientId]) {
    scene.remove(playerPositions[clientId].mesh);
    delete playerPositions[clientId];
  }
}

function updateOtherPlayerPosition(clientId, position) {
  if (!playerPositions[clientId]) {
    // If we don't have this player yet, they might have just connected
    const peer = roomConnection.party.peers[clientId];
    if (peer) {
      addPlayerAvatar(clientId, peer.username);
    } else {
      return;
    }
  }
  
  // Update the player avatar position
  playerPositions[clientId].position.set(position.x, position.y, position.z);
  playerPositions[clientId].mesh.position.copy(playerPositions[clientId].position);
}

function getRandomColor() {
  return Math.floor(Math.random() * 0xffffff);
}

function animate() {
  requestAnimationFrame(animate);
  
  const time = performance.now();
  const delta = (time - prevTime) / 1000;
  
  // Update velocity based on movement input
  velocity.x -= velocity.x * 10.0 * delta;
  velocity.z -= velocity.z * 10.0 * delta;
  
  direction.z = Number(moveForward) - Number(moveBackward);
  direction.x = Number(moveRight) - Number(moveLeft);
  direction.normalize();
  
  if (moveForward || moveBackward) velocity.z -= direction.z * moveSpeed * delta;
  if (moveLeft || moveRight) velocity.x -= direction.x * moveSpeed * delta;
  
  // Apply controls movement
  if (controls.isLocked) {
    // Get current position for collision detection
    const oldPosition = camera.position.clone();
    
    // Apply movement
    controls.moveRight(-velocity.x * delta);
    controls.moveForward(-velocity.z * delta);
    
    // Check for collisions with maze walls
    if (checkCollision()) {
      // If collision, revert to old position
      camera.position.copy(oldPosition);
    }
    
    // Broadcast player position every 100ms to reduce network traffic
    if (time % 100 < 16 && roomConnection) {
      roomConnection.send({
        type: 'playerMove',
        position: {
          x: camera.position.x,
          y: camera.position.y,
          z: camera.position.z
        }
      });
    }
  }
  
  // Update other player positions with interpolation
  for (const clientId in playerPositions) {
    if (clientId !== roomConnection.party.client.id) {
      const player = playerPositions[clientId];
      player.mesh.position.lerp(player.position, 0.1);
    }
  }
  
  prevTime = time;
  renderer.render(scene, camera);
}

function checkCollision() {
  if (!currentMazeData) return false;
  
  // Get player's grid position
  const gridX = Math.floor((camera.position.x + cellSize / 2) / cellSize);
  const gridZ = Math.floor((camera.position.z + cellSize / 2) / cellSize);
  
  // Check surrounding cells for walls
  for (let z = gridZ - 1; z <= gridZ + 1; z++) {
    for (let x = gridX - 1; x <= gridX + 1; x++) {
      if (x < 0 || x >= currentMazeData.width || z < 0 || z >= currentMazeData.height) continue;
      
      if (currentMazeData.grid[z][x] === 1) {
        // Wall cell - check if the player is too close
        const wallCenterX = x * cellSize;
        const wallCenterZ = z * cellSize;
        
        const distance = Math.sqrt(
          Math.pow(camera.position.x - wallCenterX, 2) +
          Math.pow(camera.position.z - wallCenterZ, 2)
        );
        
        if (distance < cellSize / 2 + playerCollisionRadius) {
          return true;
        }
      }
    }
  }
  
  return false;
}

function generateRandomMaze(width, height) {
  // Clear existing maze
  clearMaze();
  
  // Create a maze using randomized Prim's algorithm
  const maze = generateMazeUsingPrims(width, height);
  currentMazeData = maze;
  
  // Create floor
  const floorGeometry = new THREE.PlaneGeometry(width * cellSize, height * cellSize);
  const floorMaterial = new THREE.MeshStandardMaterial({ 
    color: getFloorColor(),
    roughness: 0.8,
    metalness: 0.2
  });
  
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((width * cellSize) / 2 - cellSize / 2, 0, (height * cellSize) / 2 - cellSize / 2);
  scene.add(floor);
  
  // Add ceiling
  const ceilingGeometry = new THREE.PlaneGeometry(width * cellSize, height * cellSize);
  const ceilingMaterial = new THREE.MeshStandardMaterial({
    color: 0x333333,
    roughness: 0.7,
    metalness: 0.3
  });
  
  const ceiling = new THREE.Mesh(ceilingGeometry, ceilingMaterial);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set((width * cellSize) / 2 - cellSize / 2, wallHeight, (height * cellSize) / 2 - cellSize / 2);
  scene.add(ceiling);
  
  // Create walls
  const wallMaterial = getWallMaterial();
  
  for (let z = 0; z < height; z++) {
    for (let x = 0; x < width; x++) {
      if (maze.grid[z][x] === 1) {
        const wallGeometry = new THREE.BoxGeometry(cellSize, wallHeight, cellSize);
        const wall = new THREE.Mesh(wallGeometry, wallMaterial);
        wall.position.set(x * cellSize, wallHeight / 2, z * cellSize);
        scene.add(wall);
      }
    }
  }
  
  // Position player at the entrance
  const startPosition = findMazeEntrance();
  camera.position.set(startPosition.x, playerHeight, startPosition.z);
}

function getWallMaterial() {
  if (wallTexture) {
    return new THREE.MeshStandardMaterial({ 
      map: wallTexture,
      roughness: 0.7,
      metalness: 0.2
    });
  }
  
  // Default wall material based on biome
  let color = 0x808080; // Default gray
  let roughness = 0.8;
  let metalness = 0.2;
  
  if (currentLabyrinth) {
    switch (currentLabyrinth.biome) {
      case 'forest':
        color = 0x4b5320; // Dark green/brown
        roughness = 0.9;
        break;
      case 'desert':
        color = 0xd2b48c; // Tan/sand
        roughness = 0.9;
        break;
      case 'ice':
        color = 0xa5f2f3; // Light blue
        roughness = 0.3;
        metalness = 0.5;
        break;
      case 'volcanic':
        color = 0x8b0000; // Dark red
        roughness = 0.7;
        break;
      case 'crystal':
        color = 0x9ac0cd; // Blue gray
        roughness = 0.2;
        metalness = 0.8;
        break;
      case 'cosmic':
        color = 0x4b0082; // Indigo
        roughness = 0.5;
        metalness = 0.7;
        break;
      case 'underwater':
        color = 0x008080; // Teal
        roughness = 0.6;
        break;
      case 'mechanical':
        color = 0x708090; // Slate gray
        roughness = 0.4;
        metalness = 0.8;
        break;
    }
  }
  
  return new THREE.MeshStandardMaterial({ 
    color: color,
    roughness: roughness,
    metalness: metalness
  });
}

function getFloorColor() {
  if (currentLabyrinth) {
    switch (currentLabyrinth.biome) {
      case 'forest': return 0x2e8b57; // Sea green
      case 'desert': return 0xf4a460; // Sandy brown
      case 'ice': return 0xe0ffff; // Light cyan
      case 'volcanic': return 0xa0522d; // Sienna
      case 'crystal': return 0xadd8e6; // Light blue
      case 'cosmic': return 0x483d8b; // Dark slate blue
      case 'underwater': return 0x5f9ea0; // Cadet blue
      case 'mechanical': return 0x696969; // Dim gray
      default: return 0x808080; // Gray
    }
  }
  return 0x808080; // Default gray
}

function clearMaze() {
  // Remove all maze objects from the scene
  scene.children.forEach(child => {
    if (child instanceof THREE.Mesh) {
      if (!(child.geometry instanceof THREE.CylinderGeometry)) {
        scene.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      }
    }
  });
}

function generateMazeUsingPrims(width, height) {
  // Initialize grid with all walls
  const grid = Array(height).fill().map(() => Array(width).fill(1));
  
  // Create frontier set
  const frontier = [];
  
  // Start with a random cell
  const startX = 1;
  const startZ = 1;
  grid[startZ][startX] = 0;
  
  // Add neighboring cells to frontier
  addFrontier(startX, startZ, frontier, grid, width, height);
  
  // Continue until frontier is empty
  while (frontier.length > 0) {
    // Pick a random frontier cell
    const randIndex = Math.floor(Math.random() * frontier.length);
    const cell = frontier[randIndex];
    frontier.splice(randIndex, 1);
    
    // Find its neighbors that are in the maze
    const neighbors = [];
    
    if (cell.x > 1 && grid[cell.z][cell.x - 2] === 0) neighbors.push({x: cell.x - 2, z: cell.z});
    if (cell.x < width - 2 && grid[cell.z][cell.x + 2] === 0) neighbors.push({x: cell.x + 2, z: cell.z});
    if (cell.z > 1 && grid[cell.z - 2][cell.x] === 0) neighbors.push({x: cell.x, z: cell.z - 2});
    if (cell.z < height - 2 && grid[cell.z + 2][cell.x] === 0) neighbors.push({x: cell.x, z: cell.z + 2});
    
    if (neighbors.length > 0) {
      // Pick a random neighbor
      const neighbor = neighbors[Math.floor(Math.random() * neighbors.length)];
      
      // Remove the wall between the cell and the neighbor
      grid[cell.z][cell.x] = 0;
      grid[(cell.z + neighbor.z) / 2][(cell.x + neighbor.x) / 2] = 0;
      
      // Add this cell's neighbors to the frontier
      addFrontier(cell.x, cell.z, frontier, grid, width, height);
    }
  }
  
  // Create entrance and exit
  grid[0][1] = 0; // Entrance
  grid[height-1][width-2] = 0; // Exit
  
  return { grid, width, height };
}

function addFrontier(x, z, frontier, grid, width, height) {
  // Check surrounding cells
  const directions = [
    {x: x - 2, z: z}, // Left
    {x: x + 2, z: z}, // Right
    {x: x, z: z - 2}, // Up
    {x: x, z: z + 2}  // Down
  ];
  
  for (const dir of directions) {
    if (dir.x > 0 && dir.x < width && dir.z > 0 && dir.z < height && grid[dir.z][dir.x] === 1) {
      // Check if already in frontier
      if (!frontier.some(cell => cell.x === dir.x && cell.z === dir.z)) {
        frontier.push({x: dir.x, z: dir.z});
      }
    }
  }
}

function findMazeEntrance() {
  // Starting position is fixed at the entrance
  return new THREE.Vector3(cellSize, playerHeight, 0);
}

