const { useState, useEffect, useRef } = React;
const { createRoot } = ReactDOM;

const App = () => {
  const [room] = useState(() => new WebsimSocket());
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentLabyrinth, setCurrentLabyrinth] = useState(null);
  const [selectedMusic, setSelectedMusic] = useState(null);
  const [musicFile, setMusicFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [formData, setFormData] = useState({
    theme: '',
    difficulty: 'medium',
    biome: 'forest',
    mood: 'mysterious'
  });
  const audioRef = useRef(null);
  const engineInitialized = useRef(false);
  
  const labyrinths = React.useSyncExternalStore(
    room.collection('labyrinth').subscribe,
    () => room.collection('labyrinth').getList().reverse()
  );

  useEffect(() => {
    if (!engineInitialized.current) {
      window.initGame(room);
      engineInitialized.current = true;
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowCreateModal(false);
        setShowGallery(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [room]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setMusicFile(file);
      setFileName(file.name);
    }
  };

  const generateLabyrinth = async () => {
    try {
      setIsGenerating(true);
      
      // Step 1: Generate detailed text description using LLM
      const textCompletion = await websim.chat.completions.create({
        messages: [
          {
            role: "system",
            content: `You are an expert at creating rich, detailed descriptions of labyrinths. 
                     Create an imaginative, evocative description of a labyrinth with the following parameters.
                     Include details about the walls, paths, atmosphere, potential hazards, and unique features.
                     Structure your response in JSON format with fields: title, description, wallDescription, pathDescription, 
                     specialFeatures, and atmosphere.`
          },
          {
            role: "user",
            content: `Generate a detailed labyrinth description with these parameters:
                      Theme: ${formData.theme || "ancient ruins"}
                      Difficulty: ${formData.difficulty}
                      Biome: ${formData.biome}
                      Mood: ${formData.mood}`
          }
        ],
        json: true
      });
      
      const labyrinthText = JSON.parse(textCompletion.content);
      
      // Step 2: Generate image based on the text description
      const imageCompletion = await websim.imageGen({
        prompt: `A detailed bird's eye view of a labyrinth. ${labyrinthText.description} The walls are ${labyrinthText.wallDescription}. The paths are ${labyrinthText.pathDescription}. The atmosphere is ${labyrinthText.atmosphere}. Style: detailed fantasy illustration, bird's eye view.`,
        aspect_ratio: "1:1"
      });
      
      // Step 3: Generate wall texture for the biome
      const wallTextureCompletion = await websim.imageGen({
        prompt: `A seamless texture pattern for the walls of a ${formData.biome} labyrinth. ${labyrinthText.wallDescription}. Highly detailed, suitable for a 3D game texture.`,
        aspect_ratio: "1:1"
      });
      
      // Step 4: Upload music file if provided
      let musicUrl = null;
      if (musicFile) {
        musicUrl = await websim.upload(musicFile);
      }
      
      // Step 5: Save to database
      const newLabyrinth = await room.collection('labyrinth').create({
        title: labyrinthText.title,
        description: labyrinthText.description,
        theme: formData.theme,
        difficulty: formData.difficulty,
        biome: formData.biome,
        mood: formData.mood,
        imageUrl: imageCompletion.url,
        wallTextureUrl: wallTextureCompletion.url,
        musicUrl: musicUrl,
        wallDescription: labyrinthText.wallDescription,
        pathDescription: labyrinthText.pathDescription,
        specialFeatures: labyrinthText.specialFeatures,
        atmosphere: labyrinthText.atmosphere
      });
      
      // Load the new labyrinth
      setCurrentLabyrinth(newLabyrinth);
      window.loadLabyrinth(newLabyrinth);
      setShowCreateModal(false);
      
      // If music was uploaded, play it
      if (musicUrl && audioRef.current) {
        audioRef.current.src = musicUrl;
        audioRef.current.play();
      }
      
    } catch (error) {
      console.error("Error generating labyrinth:", error);
      alert("Failed to generate labyrinth. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const loadLabyrinth = (labyrinth) => {
    setCurrentLabyrinth(labyrinth);
    window.loadLabyrinth(labyrinth);
    setShowGallery(false);
    
    // Load and play music if available
    if (labyrinth.musicUrl && audioRef.current) {
      audioRef.current.src = labyrinth.musicUrl;
      audioRef.current.play();
    } else if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
  };

  return (
    <div className="app-container">
      <div className="game-container">
        <div id="game-canvas"></div>
        
        <div className="ui-container">
          <button className="create-button" onClick={() => setShowCreateModal(true)}>
            Create Labyrinth
          </button>
          
          <button className="gallery-button" onClick={() => setShowGallery(true)}>
            Gallery
          </button>
          
          {currentLabyrinth && currentLabyrinth.musicUrl && (
            <div className="audio-player">
              <audio ref={audioRef} controls loop>
                <source src={currentLabyrinth.musicUrl} type="audio/mpeg" />
                Your browser does not support the audio element.
              </audio>
            </div>
          )}
          
          <div className="mobile-controls">
            <button id="control-left">←</button>
            <button id="control-up">↑</button>
            <button id="control-down">↓</button>
            <button id="control-right">→</button>
          </div>
        </div>
        
        {isGenerating && (
          <div className="loading">
            <div className="spinner"></div>
            <p>Generating your labyrinth...</p>
          </div>
        )}
        
        {showCreateModal && (
          <div className="modal">
            <h2>Create Your Labyrinth</h2>
            <div className="form-group">
              <label htmlFor="theme">Theme/Concept (be as detailed as possible)</label>
              <textarea
                id="theme"
                name="theme"
                value={formData.theme}
                onChange={handleInputChange}
                placeholder="Describe your labyrinth: e.g., Ancient Greek ruins with minotaur statues and olive tree motifs"
              />
            </div>
            
            <div className="form-group">
              <label htmlFor="difficulty">Difficulty</label>
              <select
                id="difficulty"
                name="difficulty"
                value={formData.difficulty}
                onChange={handleInputChange}
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
                <option value="insane">Insane</option>
              </select>
            </div>
            
            <div className="form-group">
              <label htmlFor="biome">Biome</label>
              <select
                id="biome"
                name="biome"
                value={formData.biome}
                onChange={handleInputChange}
              >
                <option value="forest">Forest</option>
                <option value="desert">Desert</option>
                <option value="ice">Ice</option>
                <option value="volcanic">Volcanic</option>
                <option value="crystal">Crystal Cave</option>
                <option value="cosmic">Cosmic</option>
                <option value="underwater">Underwater</option>
                <option value="mechanical">Mechanical</option>
              </select>
            </div>
            
            <div className="form-group">
              <label htmlFor="mood">Mood</label>
              <select
                id="mood"
                name="mood"
                value={formData.mood}
                onChange={handleInputChange}
              >
                <option value="mysterious">Mysterious</option>
                <option value="eerie">Eerie</option>
                <option value="peaceful">Peaceful</option>
                <option value="chaotic">Chaotic</option>
                <option value="magical">Magical</option>
                <option value="ancient">Ancient</option>
                <option value="futuristic">Futuristic</option>
              </select>
            </div>
            
            <div className="form-group file-upload">
              <label htmlFor="music-upload">
                Upload background music (optional)
                <input
                  type="file"
                  id="music-upload"
                  accept="audio/*"
                  onChange={handleFileChange}
                />
              </label>
              {fileName && <div className="file-name">Selected: {fileName}</div>}
            </div>
            
            <div className="button-container">
              <button onClick={() => setShowCreateModal(false)}>Cancel</button>
              <button onClick={generateLabyrinth} disabled={isGenerating}>
                {isGenerating ? 'Generating...' : 'Generate Labyrinth'}
              </button>
            </div>
          </div>
        )}
        
        {showGallery && (
          <div className="modal" style={{width: '80%', maxWidth: '900px'}}>
            <h2>Labyrinth Gallery</h2>
            <div className="gallery">
              {labyrinths.length === 0 ? (
                <p>No labyrinths have been created yet. Be the first to create one!</p>
              ) : (
                labyrinths.map(labyrinth => (
                  <div key={labyrinth.id} className="labyrinth-card" onClick={() => loadLabyrinth(labyrinth)}>
                    <img src={labyrinth.imageUrl} alt={labyrinth.title} className="card-image" />
                    <div className="card-content">
                      <h3 className="card-title">{labyrinth.title}</h3>
                      <p className="card-description">{labyrinth.description.substring(0, 100)}...</p>
                      <p className="card-creator">Created by {labyrinth.username}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="button-container">
              <button onClick={() => setShowGallery(false)}>Close</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const rootElement = document.getElementById('root');
const root = createRoot(rootElement);
root.render(<App />);

