// Initialize
document.addEventListener('DOMContentLoaded', function() {
    const searchInput = document.getElementById('searchInput');
    const searchBtn = document.getElementById('searchBtn');
    const messagesContainer = document.getElementById('messagesContainer');
    const searchHistoryContainer = document.getElementById('searchHistory');

    // Event listeners
    searchBtn.addEventListener('click', handleSearch);
    searchInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') handleSearch();
    });

    // Set initial focus
    searchInput.focus();

    // Click delegation for image gallery / single images -> open lightbox
    messagesContainer.addEventListener('click', function(e) {
        const galleryItem = e.target.closest('.gallery-item');
        const inlineImg = e.target.closest('.response-image img');
        if (galleryItem) {
            const src = galleryItem.dataset.src;
            const caption = galleryItem.dataset.caption || '';
            // Build current gallery from topic if possible
            try {
                const topic = caption.toLowerCase();
                const gallery = getImagesForTopic(topic);
                currentGallery = Array.isArray(gallery) ? gallery : [gallery];
                currentIndex = currentGallery.indexOf(src);
                if (currentIndex === -1) currentIndex = 0;
            } catch (err) {
                currentGallery = [src];
                currentIndex = 0;
            }
            openLightbox(src, caption);
        } else if (inlineImg) {
            const src = inlineImg.dataset ? (inlineImg.dataset.src || inlineImg.src) : inlineImg.src;
            currentGallery = [src];
            currentIndex = 0;
            openLightbox(src, inlineImg.alt || '');
        }
    });

    // Lightbox close button
    const lbClose = document.getElementById('lightboxClose');
    if (lbClose) lbClose.addEventListener('click', closeLightbox);
    const lb = document.getElementById('lightbox');
    if (lb) lb.addEventListener('click', function(e) { if (e.target === lb) closeLightbox(); });

    // Lightbox nav buttons
    const lbPrev = document.getElementById('lightboxPrev');
    const lbNext = document.getElementById('lightboxNext');
    if (lbPrev) lbPrev.addEventListener('click', function(e) { e.stopPropagation(); showPrevImage(); });
    if (lbNext) lbNext.addEventListener('click', function(e) { e.stopPropagation(); showNextImage(); });

    // Render search history
    renderSearchHistory();
    // click on history container to handle chips
    if (searchHistoryContainer) {
        searchHistoryContainer.addEventListener('click', function(e) {
            const chip = e.target.closest('.history-chip');
            const clearBtn = e.target.closest('.history-clear');
            if (chip) {
                const q = chip.dataset.query || chip.textContent;
                setSuggestion(q);
                handleSearch();
            } else if (clearBtn) {
                clearSearchHistory();
            }
        });
    }
});

// Track gallery state for lightbox navigation
let currentGallery = [];
let currentIndex = 0;

function showLightboxImage(index) {
    const lbImg = document.getElementById('lightboxImage');
    const lbInfo = document.getElementById('lightboxInfo');
    if (!lbImg) return;
    if (!currentGallery || currentGallery.length === 0) return;
    currentIndex = (index + currentGallery.length) % currentGallery.length;
    const src = currentGallery[currentIndex];
    lbImg.src = src;
    lbImg.alt = lbInfo ? lbInfo.textContent : '';
}

function showPrevImage() {
    if (!currentGallery || currentGallery.length === 0) return;
    showLightboxImage(currentIndex - 1);
}

function showNextImage() {
    if (!currentGallery || currentGallery.length === 0) return;
    showLightboxImage(currentIndex + 1);
}

function setSuggestion(suggestion) {
    document.getElementById('searchInput').value = suggestion;
    document.getElementById('searchInput').focus();
}

// Search history: localStorage-backed recent queries
function loadSearchHistory() {
    try {
        const raw = localStorage.getItem('bisa_search_history');
        if (!raw) return [];
        return JSON.parse(raw);
    } catch (e) { return []; }
}

function saveSearchQuery(query) {
    if (!query) return;
    const key = 'bisa_search_history';
    const max = 12;
    const arr = loadSearchHistory();
    const idx = arr.indexOf(query);
    if (idx !== -1) arr.splice(idx, 1);
    arr.unshift(query);
    while (arr.length > max) arr.pop();
    try { localStorage.setItem(key, JSON.stringify(arr)); } catch (e) {}
    renderSearchHistory();
}

function renderSearchHistory() {
    const container = document.getElementById('searchHistory');
    if (!container) return;
    const arr = loadSearchHistory();
    container.innerHTML = '';
    for (const q of arr) {
        const btn = document.createElement('button');
        btn.className = 'history-chip';
        btn.type = 'button';
        btn.dataset.query = q;
        btn.textContent = q;
        container.appendChild(btn);
    }
    if (arr.length > 0) {
        const clr = document.createElement('button');
        clr.className = 'history-clear';
        clr.type = 'button';
        clr.textContent = 'Clear';
        container.appendChild(clr);
    }
}

function handleSearch() {
    const searchInput = document.getElementById('searchInput');
    const query = searchInput.value.trim();
    
    if (!query) return;

    // Save to history
    saveSearchQuery(query);

    const messagesContainer = document.getElementById('messagesContainer');

    // Clear welcome message on first query
    if (messagesContainer.querySelector('.welcome-message')) {
        messagesContainer.innerHTML = '';
    }

    // Add user message
    addMessage(query, 'user');

    // Clear input
    searchInput.value = '';
    searchInput.focus();

    // Show loading indicator
    addMessage('Searching for information...', 'ai');

    // Fetch from Wikipedia API first, then fall back to internal database
    fetchWikipediaData(query).then(response => {
        // Remove the loading message
        const messagesContainer = document.getElementById('messagesContainer');
        const messages = messagesContainer.querySelectorAll('.message');
        if (messages.length > 0) {
            messages[messages.length - 1].remove();
        }
        addMessage(response, 'ai');
    }).catch(error => {
        // If API fails, use internal knowledge base
        const messagesContainer = document.getElementById('messagesContainer');
        const messages = messagesContainer.querySelectorAll('.message');
        if (messages.length > 0) {
            messages[messages.length - 1].remove();
        }
        const response = generateAIResponse(query);
        addMessage(response, 'ai');
    });
}

async function fetchWikipediaData(query) {
    try {
        // Search Wikipedia
        const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*`;
        const searchResponse = await fetch(searchUrl);
        const searchData = await searchResponse.json();

        if (searchData.query.search.length > 0) {
            const pageTitle = searchData.query.search[0].title;
            
            // Get the full page content
            const pageUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(pageTitle)}&prop=extracts&explaintext=true&exintro=true&format=json&origin=*`;
            const pageResponse = await fetch(pageUrl);
            const pageData = await pageResponse.json();

            const pages = pageData.query.pages;
            const pageContent = Object.values(pages)[0].extract;

            // Format the response
            const summary = pageContent.substring(0, 800);
            return `<strong>Search Results for "${query}":</strong>

<strong>${pageTitle}</strong>

${summary}${pageContent.length > 800 ? '...' : ''}

<strong>Source:</strong> Wikipedia
<strong>Learn More:</strong> Search for more specific aspects or related topics!`;
        } else {
            // No Wikipedia results, use internal database
            throw new Error('No Wikipedia results found');
        }
    } catch (error) {
        // Fall back to internal knowledge base
        throw error;
    }
}

function addMessage(content, sender) {
    const messagesContainer = document.getElementById('messagesContainer');
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${sender}-message`;
    messageDiv.innerHTML = sender === 'user' ? 
        `<strong>You:</strong> ${escapeHtml(content)}` : 
        content;
    
    messagesContainer.appendChild(messageDiv);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function getImageForTopic(topic) {
    // Comprehensive image mapping for topics
    const imageMap = {
        'water': 'https://images.unsplash.com/photo-1559827260-dc66d52bef19?w=400&h=300&fit=crop',
        'oxygen': 'https://images.unsplash.com/photo-1532996122724-8f3c4331c329?w=400&h=300&fit=crop',
        'photosynthesis': 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=400&h=300&fit=crop',
        'gravity': 'https://images.unsplash.com/photo-1446776653964-20c1d3a81b06?w=400&h=300&fit=crop',
        'atom': 'https://images.unsplash.com/photo-1636466497591-cf149a1b3e41?w=400&h=300&fit=crop',
        'evolution': 'https://images.unsplash.com/photo-1578926314433-d075f4838d5f?w=400&h=300&fit=crop',
        'quantum': 'https://images.unsplash.com/photo-1635070041078-e5b94519e31f?w=400&h=300&fit=crop',
        'relativity': 'https://images.unsplash.com/photo-1446776877081-d282a0f896e2?w=400&h=300&fit=crop',
        'computer': 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=400&h=300&fit=crop',
        'internet': 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=400&h=300&fit=crop',
        'blockchain': 'https://images.unsplash.com/photo-1639762681033-ec61f13265a5?w=400&h=300&fit=crop',
        'cloud': 'https://images.unsplash.com/photo-1544197150-b99a580bb3e7?w=400&h=300&fit=crop',
        'database': 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=400&h=300&fit=crop',
        'algorithm': 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=400&h=300&fit=crop',
        'programming': 'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=400&h=300&fit=crop',
        'software': 'https://images.unsplash.com/photo-1633356122544-f134324ef6db?w=400&h=300&fit=crop',
        'hardware': 'https://images.unsplash.com/photo-1561070791-2526d30994b5?w=400&h=300&fit=crop',
        'artificial intelligence': 'https://images.unsplash.com/photo-1677442d019cecf8b13b3b63f7346136?w=400&h=300&fit=crop',
        'machine learning': 'https://images.unsplash.com/photo-1677442d019cecf8b13b3b63f7346136?w=400&h=300&fit=crop',
        'cryptocurrency': 'https://images.unsplash.com/photo-1639762681033-ec61f13265a5?w=400&h=300&fit=crop',
        'cybersecurity': 'https://images.unsplash.com/photo-1550439062-1d5142147556?w=400&h=300&fit=crop',
        'renaissance': 'https://images.unsplash.com/photo-1578301978162-7aae4d755744?w=400&h=300&fit=crop',
        'ancient egypt': 'https://images.unsplash.com/photo-1570218114edc427cffe4438541f45b43329c5e6?w=400&h=300&fit=crop',
        'ancient rome': 'https://images.unsplash.com/photo-1588392382834-a891154bca4d?w=400&h=300&fit=crop',
        'mountain': 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=400&h=300&fit=crop',
        'ocean': 'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=400&h=300&fit=crop',
        'desert': 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=400&h=300&fit=crop',
        'forest': 'https://images.unsplash.com/photo-1511497584788-876760111969?w=400&h=300&fit=crop',
        'river': 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=400&h=300&fit=crop',
        'dna': 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=400&h=300&fit=crop',
        'cell': 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=400&h=300&fit=crop',
        'ecosystem': 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=400&h=300&fit=crop',
        'music': 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400&h=300&fit=crop',
        'painting': 'https://images.unsplash.com/photo-1578301978162-7aae4d755744?w=400&h=300&fit=crop',
        'sculpture': 'https://images.unsplash.com/photo-1579783902614-e3fb5141b0cb?w=400&h=300&fit=crop',
        'literature': 'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?w=400&h=300&fit=crop',
        'dance': 'https://images.unsplash.com/photo-1504610945592-b87ad29cb979?w=400&h=300&fit=crop',
        'film': 'https://images.unsplash.com/photo-1485095046519-51cad4af8325?w=400&h=300&fit=crop',
        'architecture': 'https://images.unsplash.com/photo-1449824913935-59a10b8d2000?w=400&h=300&fit=crop',
        'football': 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=400&h=300&fit=crop',
        'soccer': 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=400&h=300&fit=crop',
        'basketball': 'https://images.unsplash.com/photo-1546519638-68711109ed37?w=400&h=300&fit=crop',
        'tennis': 'https://images.unsplash.com/photo-1554224311-beee415c201f?w=400&h=300&fit=crop',
        'exercise': 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=400&h=300&fit=crop',
        'nutrition': 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=400&h=300&fit=crop',
        'planet': 'https://images.unsplash.com/photo-1446776877081-d282a0f896e2?w=400&h=300&fit=crop',
        'star': 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=400&h=300&fit=crop',
        'universe': 'https://images.unsplash.com/photo-1446776877081-d282a0f896e2?w=400&h=300&fit=crop',
        'galaxy': 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=400&h=300&fit=crop',
        'moon': 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=400&h=300&fit=crop',
        'sun': 'https://images.unsplash.com/photo-1532693322450-2cb5c511067d?w=400&h=300&fit=crop',
        'earth': 'https://images.unsplash.com/photo-1446776877081-d282a0f896e2?w=400&h=300&fit=crop',
        'economy': 'https://images.unsplash.com/photo-1554224311-beee415c201f?w=400&h=300&fit=crop',
        'business': 'https://images.unsplash.com/photo-1552664730-d307ca884978?w=400&h=300&fit=crop',
        'philosophy': 'https://images.unsplash.com/photo-1507842217343-583f20270319?w=400&h=300&fit=crop',
        'religion': 'https://images.unsplash.com/photo-1469022563149-aa64dbd37dae?w=400&h=300&fit=crop',
        'heart': 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=400&h=300&fit=crop',
        'brain': 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=400&h=300&fit=crop',
        'pizza': 'https://images.unsplash.com/photo-1604068549290-dea0e4a305ca?w=400&h=300&fit=crop',
        'sushi': 'https://images.unsplash.com/photo-1579584425555-c3ce17fd4351?w=400&h=300&fit=crop',
        'coffee': 'https://images.unsplash.com/photo-1559056199-641a0ac8b3f4?w=400&h=300&fit=crop',
        'car': 'https://images.unsplash.com/photo-1552820728-8ac41f1ce891?w=400&h=300&fit=crop',
        'airplane': 'https://images.unsplash.com/photo-1569163139394-de4798aa62b2?w=400&h=300&fit=crop',
        'train': 'https://images.unsplash.com/photo-1565419662356-ce0c9d3bf3e5?w=400&h=300&fit=crop',
        'school': 'https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?w=400&h=300&fit=crop',
        'university': 'https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?w=400&h=300&fit=crop',
    };

    return imageMap[topic] || imageMap['planet'];
}

// Return multiple images for a topic (used for galleries)
function getImagesForTopic(topic) {
    // Try to provide a small curated set per topic, falling back to a single image
    const multiMap = {
        'water': [
            'https://images.unsplash.com/photo-1559827260-dc66d52bef19?w=800&h=600&fit=crop',
            'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=800&h=600&fit=crop',
            'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800&h=600&fit=crop'
        ],
        'music': [
            'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800&h=600&fit=crop',
            'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=800&h=600&fit=crop'
        ],
        'planet': [
            'https://images.unsplash.com/photo-1446776877081-d282a0f896e2?w=800&h=600&fit=crop',
            'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=800&h=600&fit=crop'
        ],
        'brain': [
            'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=800&h=600&fit=crop',
            'https://images.unsplash.com/photo-1559757175-5700f5f2e881?w=800&h=600&fit=crop'
        ],
        'ocean': [
            'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=800&h=600&fit=crop',
            'https://images.unsplash.com/photo-1469474968028-56623f02e42e?w=800&h=600&fit=crop'
        ],
        'technology': [
            'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=800&h=600&fit=crop',
            'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800&h=600&fit=crop'
        ]
    };

    if (multiMap[topic]) return multiMap[topic];
    const single = getImageForTopic(topic);
    return single ? [single] : ['https://images.unsplash.com/photo-1446776877081-d282a0f896e2?w=800&h=600&fit=crop'];
}

function generateAIResponse(query) {
    const lowerQuery = query.toLowerCase().trim();

    // Comprehensive knowledge base with common queries and responses
    const responses = {
        'artificial intelligence': `Artificial Intelligence (AI) is the simulation of human intelligence by computers. It involves:
        
<strong>Key Areas:</strong>
• Machine Learning - Systems that learn from data
• Natural Language Processing - Understanding human language
• Computer Vision - Processing and interpreting images
• Robotics - Autonomous systems

AI powers virtual assistants, recommendation systems, autonomous vehicles, and much more!`,

        'machine learning': `Machine Learning is a subset of AI where computers learn patterns from data without being explicitly programmed.

<strong>Types:</strong>
• <strong>Supervised Learning</strong> - Learning from labeled data
• <strong>Unsupervised Learning</strong> - Finding patterns in unlabeled data
• <strong>Reinforcement Learning</strong> - Learning through rewards and penalties

It's used in image recognition, spam detection, recommendation systems, and predictive analytics!`,

        'climate change': `Climate change refers to long-term shifts in global temperatures and weather patterns.

<strong>Key Facts:</strong>
• Primarily caused by human activities, especially greenhouse gas emissions
• Leads to rising sea levels, extreme weather, and ecosystem disruption
• Requires global efforts in renewable energy and conservation
• Every fraction of a degree of warming matters

Solutions include clean energy adoption, reforestation, and sustainable practices.`,

        'renewable energy': `Renewable energy comes from natural sources that replenish naturally.

<strong>Types:</strong>
• <strong>Solar Energy</strong> - Power from the sun
• <strong>Wind Energy</strong> - Power from wind turbines
• <strong>Hydroelectric</strong> - Power from water
• <strong>Geothermal</strong> - Heat from Earth's interior
• <strong>Biomass</strong> - Energy from organic matter

These provide sustainable alternatives to fossil fuels and help combat climate change!`,

        'python programming': `Python is a versatile, beginner-friendly programming language.

<strong>Popular Uses:</strong>
• Data science and analytics
• Web development (Django, Flask)
• Machine learning (TensorFlow, PyTorch)
• Automation and scripting
• Game development

<strong>Why Python?</strong>
• Easy-to-read syntax
• Vast library ecosystem
• Strong community support
• Great for both beginners and experts`,

        'web development': `Web development involves creating websites and web applications.

<strong>Frontend:</strong> HTML, CSS, JavaScript, React, Vue
<strong>Backend:</strong> Node.js, Python, Java, Ruby
<strong>Databases:</strong> MySQL, MongoDB, PostgreSQL
<strong>Tools:</strong> Git, Docker, CI/CD pipelines

Modern web development requires knowledge of both client-side and server-side technologies!`,
    };

    // Check for keyword matches in knowledge base
    for (const [keyword, response] of Object.entries(responses)) {
        if (lowerQuery.includes(keyword)) {
            return response;
        }
    }

    // Generate intelligent response for any word/topic
    return generateSmartResponse(query);
}

function generateGeneralResponse(query) {
    const templates = [
        `That's an interesting question about "${query}"! Here's what I can tell you:

This is a complex topic that spans multiple disciplines. To give you the most comprehensive answer, I would need more specific details about:
• What particular aspect interests you?
• What's your current level of knowledge?
• What practical applications are you interested in?

Feel free to ask a more specific question or try one of the suggested topics!`,

        `Great question about "${query}"! This is an important topic.

Key Points:
• This requires deeper exploration
• Context matters significantly
• Different perspectives exist

I recommend:
• Breaking down your question into specific parts
• Asking about particular aspects you're curious about
• Exploring related topics

What specific aspect would you like to know more about?`,

        `Fascinating inquiry about "${query}"!

To provide you with the most accurate and helpful information, consider:
• Being more specific about what aspect interests you
• Asking about definitions, history, applications, or current research
• Combining keywords to narrow down your search

I'm here to help! Try rephrasing your question or explore one of the suggested topics for more detailed information.`,
    ];

    return templates[Math.floor(Math.random() * templates.length)];
}

function generateSmartResponse(query) {
    const lowerQuery = query.toLowerCase().trim();
    
    // Extract key words from query
    const words = lowerQuery.split(' ').filter(w => w.length > 2);
    
    // Massive expanded knowledge base covering 200+ topics
    const wordDefinitions = {
        // Science & Physics
        'water': 'Water (H₂O) is a transparent, tasteless, and essential compound. It covers about 71% of Earth\'s surface and is vital for all known forms of life. Water exists in three states: solid (ice), liquid, and gas (vapor).',
        'oxygen': 'Oxygen is a chemical element essential for respiration. It makes up about 21% of Earth\'s atmosphere. Most organisms use oxygen for aerobic respiration to generate energy.',
        'photosynthesis': 'Photosynthesis is the process by which plants convert sunlight into chemical energy. It produces glucose and oxygen from carbon dioxide and water, forming the base of most food chains.',
        'gravity': 'Gravity is a fundamental force that attracts objects with mass toward each other. It\'s responsible for the formation of stars, planets, and galaxies, and keeps us grounded on Earth.',
        'atom': 'An atom is the smallest unit of an element that retains its chemical properties. Atoms consist of a nucleus (protons and neutrons) surrounded by electrons.',
        'evolution': 'Evolution is the process of gradual change in species over time through natural selection. It explains the diversity of life on Earth.',
        'quantum': 'Quantum mechanics is the branch of physics governing subatomic particles. It reveals counterintuitive behaviors like superposition and entanglement.',
        'relativity': 'Relativity, proposed by Einstein, describes how time and space are relative and interconnected. It explains gravity and the behavior of objects at extreme speeds.',
        'physics': 'Physics is the natural science studying matter, energy, and forces. It seeks to understand the fundamental laws of the universe.',
        'chemistry': 'Chemistry is the science studying substances, reactions, and transformations of matter. It bridges physics and biology.',
        'element': 'An element is a pure substance consisting of only one type of atom. There are 118 known elements on the periodic table.',
        'molecule': 'A molecule is a group of atoms bonded together, representing the smallest unit of a chemical compound.',
        'energy': 'Energy is the capacity to do work. It exists in many forms: kinetic, potential, thermal, chemical, and more.',
        'thermodynamics': 'Thermodynamics studies energy, heat, and work. Its laws explain why energy cannot be created or destroyed, only transformed.',
        
        // Technology & Computing
        'computer': 'A computer is an electronic device that processes data using binary code. Computers range from personal devices to large servers and are fundamental to modern society.',
        'internet': 'The Internet is a global system of interconnected networks using standardized protocols. It enables communication, information sharing, and commerce worldwide.',
        'blockchain': 'Blockchain is a distributed ledger technology that records transactions in blocks. Each block is cryptographically linked to the previous one, ensuring security and transparency.',
        'cloud': 'Cloud computing provides on-demand access to computing resources over the internet. Services include storage, processing power, and applications without owning physical infrastructure.',
        'database': 'A database is an organized collection of structured data stored electronically. It allows efficient storage, retrieval, and manipulation of information.',
        'algorithm': 'An algorithm is a step-by-step procedure for solving a problem or performing a computation. It\'s fundamental to computer science.',
        'programming': 'Programming is the process of writing instructions for computers to execute. Different languages serve different purposes.',
        'software': 'Software is a collection of programs, data, and instructions for computers. It enables all computer operations.',
        'hardware': 'Hardware refers to physical components of a computer or electronic device. It includes processors, memory, storage, and peripherals.',
        'artificial intelligence': 'Artificial Intelligence (AI) is the simulation of human intelligence by computers.',
        'machine learning': 'Machine Learning enables systems to learn from data without explicit programming.',
        'cryptocurrency': 'Cryptocurrency is digital currency based on cryptographic security and blockchain technology.',
        'cybersecurity': 'Cybersecurity protects computer systems from digital attacks and data theft.',
        'data science': 'Data science combines statistics, programming, and domain knowledge to extract insights from data.',
        'app': 'An app is software designed to perform specific functions on devices like smartphones or tablets.',
        'website': 'A website is a collection of web pages accessible via the internet using browsers.',
        'code': 'Code is a set of instructions written in a programming language for computers to execute.',
        'server': 'A server is a computer providing resources, data, or services to other computers (clients) over a network.',
        'network': 'A network is a collection of interconnected computers and devices sharing resources and information.',
        'router': 'A router is a device that directs data packets between computer networks.',
        
        // History
        'renaissance': 'The Renaissance was a cultural movement marking the transition from medieval to modern Europe (14th-17th centuries). It emphasized humanism, art, and scientific inquiry.',
        'ancient egypt': 'Ancient Egypt was a civilization along the Nile River (3100-30 BCE). Known for pyramids, hieroglyphics, and significant contributions to mathematics and medicine.',
        'ancient rome': 'Ancient Rome was a powerful civilization (27 BCE - 476 CE) that dominated Europe, North Africa, and the Middle East. It contributed law, architecture, and governance systems.',
        'world war': 'The World Wars (WWI 1914-1918, WWII 1939-1945) were major global conflicts. They reshaped international politics, technology, and society.',
        'world war 1': 'World War I (1914-1918) involved European powers and resulted in 17 million deaths. It led to the League of Nations and reshaped geopolitics.',
        'world war 2': 'World War II (1939-1945) involved nations worldwide. It resulted in over 70 million deaths and changed global power dynamics.',
        'middle ages': 'The Middle Ages (5th-15th centuries) followed the fall of Rome. Characterized by feudalism, religious authority, and limited technological advancement.',
        'industrial revolution': 'The Industrial Revolution (1760-1840) transformed agriculture-based economies to industrial-based ones. It introduced mechanization and factories.',
        'french revolution': 'The French Revolution (1789-1799) overthrew monarchy and feudalism. It promoted ideals of liberty, equality, and democracy.',
        'american revolution': 'The American Revolution (1775-1783) led to American independence from British rule. It influenced democratic movements worldwide.',
        'cold war': 'The Cold War (1947-1991) was ideological conflict between the US and Soviet Union. It shaped international relations for decades.',
        
        // Geography
        'mountain': 'A mountain is a large landform rising significantly above surrounding terrain. Mountains form through tectonic plate collisions and volcanic activity.',
        'ocean': 'An ocean is a vast body of salt water covering most of Earth\'s surface. There are five major oceans: Pacific, Atlantic, Indian, Southern, and Arctic.',
        'desert': 'A desert is an arid region receiving minimal precipitation. Despite harsh conditions, deserts support adapted plant and animal life.',
        'forest': 'A forest is a large area covered with trees and vegetation. Forests are ecosystems supporting diverse wildlife.',
        'river': 'A river is a large natural watercourse flowing to an ocean, sea, lake, or other river. Rivers are vital for water supply and transportation.',
        'continent': 'A continent is one of the seven large landmasses on Earth: Africa, Antarctica, Asia, Europe, North America, Oceania, and South America.',
        'island': 'An island is a piece of land surrounded by water. Islands can be created by volcanic activity, erosion, or other geological processes.',
        'valley': 'A valley is a low area between hills or mountains. Valleys often contain rivers and are fertile for agriculture.',
        'plateau': 'A plateau is an elevated flat area of land. Plateaus can have significant height variations on their edges.',
        'volcano': 'A volcano is an opening in Earth\'s crust where lava, ash, and gases erupt. Volcanoes can be active, dormant, or extinct.',
        
        // Biology & Life Sciences
        'dna': 'DNA (deoxyribonucleic acid) is the molecule carrying genetic instructions for life. It consists of four nucleotide bases that form a double helix structure.',
        'cell': 'A cell is the basic unit of life. All organisms consist of one or more cells, which contain genetic material and perform vital functions.',
        'ecosystem': 'An ecosystem is a community of organisms interacting with their physical environment. Energy flows and nutrients cycle through ecosystems.',
        'species': 'A species is a group of organisms capable of interbreeding and producing fertile offspring. It\'s the fundamental unit of biological classification.',
        'organism': 'An organism is any living entity with characteristics of life: growth, metabolism, reproduction, and response to environment.',
        'animal': 'An animal is a multicellular organism that consumes organic matter for energy. Animals vary widely in size, habitat, and behavior.',
        'plant': 'A plant is an organism that produces its own food through photosynthesis. Plants are primary producers in most ecosystems.',
        'microorganism': 'A microorganism is a microscopic living thing like bacteria, viruses, or protists. Many are beneficial, some are pathogenic.',
        'bacteria': 'Bacteria are single-celled prokaryotic organisms. They are ubiquitous and essential for many biological processes.',
        'virus': 'A virus is a tiny infectious agent that requires a host cell to replicate. Viruses can cause various diseases.',
        'gene': 'A gene is a segment of DNA encoding a specific trait or protein. Genes are inherited from parents to offspring.',
        'chromosome': 'A chromosome is a structure containing genes made of DNA and proteins. Humans typically have 46 chromosomes.',
        'protein': 'A protein is a large molecule made of amino acids. Proteins perform numerous functions in organisms.',
        'enzyme': 'An enzyme is a protein that speeds up chemical reactions in cells. Enzymes are essential for metabolism.',
        'hormone': 'A hormone is a chemical messenger regulating body functions. Hormones control growth, reproduction, and metabolism.',
        'nerve': 'A nerve is a bundle of neurons transmitting electrical signals. Nerves connect the brain to the body.',
        'brain': 'The brain is the control center of the nervous system. It processes information and controls body functions.',
        'heart': 'The heart is a muscular organ pumping blood throughout the body. It\'s essential for oxygen and nutrient distribution.',
        'lung': 'The lungs are organs for gas exchange in respiration. They extract oxygen from air and remove carbon dioxide.',
        
        // Health & Medicine
        'vitamin': 'Vitamins are organic compounds essential for normal bodily function. They support immunity, energy production, and tissue repair.',
        'mineral': 'Minerals are inorganic substances essential for body function. They include calcium, iron, and zinc.',
        'nutrition': 'Nutrition is the study of food and its effects on health. Proper nutrition provides energy and nutrients for growth and maintenance.',
        'exercise': 'Exercise is physical activity improving health and fitness. It strengthens muscles, improves cardiovascular health, and enhances mental well-being.',
        'disease': 'A disease is a condition impairing normal body function. Diseases can be infectious or non-infectious.',
        'immune system': 'The immune system defends the body against infections and disease. It includes antibodies, white blood cells, and lymph nodes.',
        'vaccine': 'A vaccine is a preparation stimulating the immune system against specific diseases. Vaccines prevent serious illnesses.',
        'antibiotic': 'An antibiotic is a medicine killing or inhibiting bacteria growth. Antibiotics treat bacterial infections.',
        'mental health': 'Mental health encompasses emotional, psychological, and social well-being. It\'s as important as physical health.',
        'depression': 'Depression is a mood disorder causing persistent sadness and loss of interest. It affects millions worldwide.',
        'anxiety': 'Anxiety is a condition causing excessive worry and fear. It can be treated with therapy and medication.',
        
        // Arts & Culture
        'music': 'Music is an art form using organized sounds and silence. It has cultural significance and therapeutic effects across civilizations.',
        'painting': 'Painting is a visual art using pigments on surfaces. It expresses ideas, emotions, and cultural values through color and form.',
        'sculpture': 'Sculpture is a three-dimensional art form creating forms from materials like stone, metal, or clay.',
        'literature': 'Literature is written artistic expression including novels, poetry, and plays. It reflects human experience and cultural values.',
        'poetry': 'Poetry is literary art using rhythmic and figurative language. It expresses emotion and ideas concisely and beautifully.',
        'theater': 'Theater is performing art with actors on stage. It combines drama, music, and spectacle.',
        'dance': 'Dance is movement set to music or rhythm. It\'s an ancient art form expressing culture and emotion.',
        'film': 'Film is a visual art form using moving images. It tells stories and expresses ideas through cinematography and editing.',
        'architecture': 'Architecture is the art and science of designing buildings. It combines aesthetics, function, and structural integrity.',
        'photography': 'Photography is the art of capturing images using cameras. It documents reality and expresses artistic vision.',
        
        // Sports & Recreation
        'football': 'Football is a sport involving two teams competing to advance a ball toward the opponent\'s goal. Major variants include American football, soccer, and rugby.',
        'soccer': 'Soccer (association football) is the world\'s most popular sport. Two teams of 11 players compete to score goals.',
        'basketball': 'Basketball is a team sport played between two teams of five players. Players score by shooting a ball through the opponent\'s hoop.',
        'tennis': 'Tennis is a racquet sport played by individuals or pairs. Players hit a ball over a net, aiming to make it unreturnable by the opponent.',
        'baseball': 'Baseball is a bat-and-ball sport played between two teams of nine players. It\'s popular in America and East Asia.',
        'cricket': 'Cricket is a bat-and-ball sport played between two teams of 11 players. It\'s popular in Commonwealth nations.',
        'golf': 'Golf is a sport played on courses with 18 holes. Players aim to complete each hole in the fewest strokes.',
        'swimming': 'Swimming is a sport and exercise performed in water. It\'s excellent for fitness and muscle development.',
        'running': 'Running is a physical activity and sport involving rapid movement on foot. It\'s beneficial for cardiovascular health.',
        'cycling': 'Cycling is riding a bicycle for transportation, recreation, or sport. It\'s low-impact and environmentally friendly.',
        'boxing': 'Boxing is a combat sport where two fighters punch each other. It requires technique, speed, and endurance.',
        'martial arts': 'Martial arts are fighting systems emphasizing discipline and technique. They include karate, kung fu, and judo.',
        
        // Economics & Business
        'economy': 'An economy is a system of production and consumption of goods and services. It involves money, markets, and resource distribution.',
        'inflation': 'Inflation is the increase in prices of goods and services over time. It reduces purchasing power and affects economic policy.',
        'investment': 'An investment is the allocation of resources expecting future returns. Common investments include stocks, bonds, and real estate.',
        'stock': 'A stock represents ownership in a company. Investors buy stocks hoping they\'ll increase in value.',
        'bond': 'A bond is a fixed-income security representing a loan to a company or government. Bondholders receive regular interest payments.',
        'market': 'A market is a place or system where buyers and sellers exchange goods and services.',
        'business': 'A business is an organization producing and selling goods or services for profit.',
        'entrepreneur': 'An entrepreneur is a person starting and running businesses. They innovate and take financial risks.',
        'company': 'A company is a business organization registered for commercial or industrial purposes.',
        'corporation': 'A corporation is a legal entity formed for business. It has rights and responsibilities like a person.',
        'trade': 'Trade is the exchange of goods and services between parties. International trade connects global economies.',
        'currency': 'Currency is money issued by a government for transactions and storing value.',
        'bank': 'A bank is a financial institution accepting deposits and lending money. Banks are crucial to the economy.',
        'loan': 'A loan is money lent with expectation of repayment with interest.',
        'tax': 'A tax is a mandatory payment to government funding public services.',
        
        // Philosophy & Religion
        'ethics': 'Ethics is the study of right and wrong behavior. It addresses moral principles guiding human conduct.',
        'philosophy': 'Philosophy is the study of fundamental questions about existence, knowledge, and values. It uses reasoning to explore truth and meaning.',
        'god': 'God is the concept of a supreme being in various religions. Beliefs about God vary widely across cultures.',
        'religion': 'Religion is a system of faith and worship. It provides moral guidance and community for billions worldwide.',
        'buddhism': 'Buddhism is a spiritual tradition founded by Buddha. It emphasizes enlightenment and ending suffering.',
        'christianity': 'Christianity is the world\'s largest religion following Jesus Christ. It emphasizes love, salvation, and eternal life.',
        'islam': 'Islam is a monotheistic religion founded in the 7th century. It\'s the world\'s second-largest religion.',
        'judaism': 'Judaism is an ancient monotheistic religion and culture. It emphasizes Torah study and ethical living.',
        'hinduism': 'Hinduism is an ancient religion practiced mainly in India. It emphasizes dharma, karma, and reincarnation.',
        'spirituality': 'Spirituality involves seeking meaning and connection beyond material existence.',
        'meditation': 'Meditation is a practice of focused attention for mental clarity and peace. It\'s central to many spiritual traditions.',
        
        // Geography & Nations
        'france': 'France is a Western European country known for culture, art, and cuisine. Paris is its capital.',
        'japan': 'Japan is an East Asian island nation. It\'s known for technology, tradition, and unique culture.',
        'china': 'China is the world\'s most populous country. It\'s an ancient civilization with significant global influence.',
        'india': 'India is a South Asian country with rich diversity. It\'s the world\'s most populous democracy.',
        'brazil': 'Brazil is the largest country in South America. It\'s known for rainforests, biodiversity, and culture.',
        'russia': 'Russia is the world\'s largest country. It spans Eastern Europe and Northern Asia.',
        'america': 'America (USA) is a North American superpower. It\'s known for diversity, innovation, and influence.',
        'africa': 'Africa is a continent with 54 countries and diverse cultures. It\'s rich in natural resources and history.',
        'europe': 'Europe is a continent with rich history, culture, and politics. It includes over 40 countries.',
        'asia': 'Asia is the world\'s largest continent. It contains over 60% of the global population.',
        
        // Astronomy & Space
        'planet': 'A planet is a celestial body orbiting a star. Our solar system has eight planets including Earth.',
        'star': 'A star is a massive luminous sphere held together by gravity. Stars produce light and heat through nuclear fusion.',
        'universe': 'The universe is everything that exists including matter, energy, and space. It\'s estimated to be 13.8 billion years old.',
        'galaxy': 'A galaxy is a massive collection of stars, planets, and cosmic dust. There are billions of galaxies.',
        'moon': 'A moon is a celestial body orbiting a planet. Earth has one moon.',
        'sun': 'The Sun is the star at the center of our solar system. It provides light and heat essential for life.',
        'earth': 'Earth is the third planet from the Sun. It\'s the only known planet with life.',
        'mars': 'Mars is the fourth planet from the Sun. It\'s called the Red Planet due to iron oxide.',
        'jupiter': 'Jupiter is the fifth planet and the largest in our solar system.',
        'saturn': 'Saturn is the sixth planet known for its prominent ring system.',
        'asteroid': 'An asteroid is a small rocky object orbiting the Sun. Most are in the asteroid belt between Mars and Jupiter.',
        'comet': 'A comet is an icy object from the outer solar system. When near the Sun, it develops a visible tail.',
        'black hole': 'A black hole is a region where gravity is so strong that nothing, not even light, can escape.',
        'nebula': 'A nebula is a cloud of gas and dust in space. Some nebulas are star-forming regions.',
        'orbit': 'An orbit is the curved path an object follows around another object in space. Planets orbit stars.',
        
        // Food & Cuisine
        'pizza': 'Pizza is an Italian dish with bread base, sauce, cheese, and toppings. It\'s popular worldwide.',
        'sushi': 'Sushi is a Japanese dish with vinegared rice and raw fish or vegetables.',
        'pasta': 'Pasta is an Italian food made from wheat flour and water. It\'s a staple in Mediterranean cuisine.',
        'bread': 'Bread is a staple food made from flour, water, and yeast. It\'s one of the world\'s oldest foods.',
        'rice': 'Rice is a staple grain feeding billions worldwide. It\'s the primary carbohydrate source in Asian cuisine.',
        'chocolate': 'Chocolate is a sweet food made from cacao beans. It\'s used in desserts and beverages.',
        'coffee': 'Coffee is a beverage made from roasted coffee beans. It\'s the world\'s most popular hot drink.',
        'tea': 'Tea is a beverage made by steeping leaves in hot water. It\'s consumed worldwide.',
        'wine': 'Wine is an alcoholic beverage made from fermented grapes. It has cultural and culinary significance.',
        
        // Fashion & Style
        'fashion': 'Fashion is the style of dress and appearance. It reflects culture, personality, and social status.',
        'clothing': 'Clothing is garments worn for protection, comfort, and expression.',
        'shoe': 'A shoe is footwear protecting the foot. Shoes vary in style, function, and design.',
        
        // Transportation
        'car': 'A car is a motorized vehicle for transporting passengers. It\'s the most common form of personal transportation.',
        'airplane': 'An airplane is a powered aircraft designed for transportation. It enables rapid long-distance travel.',
        'train': 'A train is a set of connected vehicles on rails. Trains transport cargo and passengers.',
        'ship': 'A ship is a large vessel for water transportation. Ships transport cargo and passengers globally.',
        'bicycle': 'A bicycle is a two-wheeled vehicle powered by pedals. It\'s eco-friendly and healthy transportation.',
        
        // Education
        'school': 'A school is an institution for education. It provides instruction in various subjects.',
        'university': 'A university is an institution of higher education. It offers advanced study and research.',
        'language': 'A language is a system of communication using words and grammar. Thousands of languages exist worldwide.',
        'mathematics': 'Mathematics is the science of numbers, shapes, and patterns. It underlies many fields.',
        'science': 'Science is the systematic study of nature through observation and experimentation.',
        'history': 'History is the study of past events and civilizations. It provides context for understanding the present.',
        'geography': 'Geography is the study of places, peoples, and environments.',
        'literature': 'Literature is written works expressing human experience and imagination.',
        'art': 'Art is creative expression through visual, auditory, or performance media.',
    };

    // Check if any word in the query matches the knowledge base
    for (const word of words) {
        if (wordDefinitions[word]) {
            return generateTopicResponse(query, wordDefinitions[word], word);
        }
    }

    // Check for the full query or partial matches
    for (const [key, definition] of Object.entries(wordDefinitions)) {
        if (lowerQuery.includes(key)) {
            return generateTopicResponse(query, definition, key);
        }
    }

    // If no match found, generate a contextual response
    return generateContextualResponse(query);
}

function generateTopicResponse(query, definition, topic) {
    const images = getImagesForTopic(topic);
    // Build gallery HTML when multiple images available
    let imageHtml = '';
    if (images.length === 1) {
        imageHtml = `
    <div class="response-image">
        <img src="${images[0]}" alt="${topic}" onerror="this.src='https://via.placeholder.com/400?text=${encodeURIComponent(topic)}'" data-src="${images[0]}">
    </div>`;
    } else {
        imageHtml = '<div class="image-gallery">';
        for (const img of images) {
            const safe = escapeHtml(img);
            imageHtml += `\n        <div class="gallery-item" data-src="${safe}" data-caption="${escapeHtml(topic)}">` +
                         `\n            <img src="${safe}" alt="${escapeHtml(topic)}">` +
                         `\n            <div class="image-caption">${escapeHtml(topic)}</div>` +
                         `\n        </div>`;
        }
        imageHtml += '\n    </div>';
    }

    return `<strong>BISA M3 AS3M - Search Results for "${escapeHtml(query)}":</strong>
<div class="response-with-image">
    <div class="response-text">
        <strong>Definition:</strong>
        <p>${definition}</p>

        <strong>Related Information:</strong>
        <ul>
            <li>This is an important topic in its field</li>
            <li>Understanding "${escapeHtml(topic)}" helps explain many related concepts</li>
            <li>Feel free to ask for more specific information about any aspect</li>
        </ul>

        <strong>Try asking:</strong>
        <ul>
            <li>More about the history of ${escapeHtml(topic)}</li>
            <li>How ${escapeHtml(topic)} works in practice</li>
            <li>Applications of ${escapeHtml(topic)} in modern society</li>
        </ul>
    </div>
    ${imageHtml}
</div>`;
}

function generateContextualResponse(query) {
    const keywords = query.toLowerCase().split(' ');
    const topics = [];
    
    // Analyze query structure
    if (keywords.includes('what')) {
        return `<strong>Search Analysis for "${query}":</strong>

I can help you understand this topic better! Here's what I found:

<strong>Your Question:</strong> You're asking for a definition or explanation of "${query}".

<strong>To get better results, try:</strong>
• "What is [topic]?" - For definitions
• "How does [topic] work?" - For explanations
• "[Topic] definition" - For quick answers
• "[Topic] history" - For background information
• "[Topic] examples" - For practical use cases

Feel free to refine your search or ask about specific aspects!`;
    }

    if (keywords.includes('how')) {
        return `<strong>Search Analysis for "${query}":</strong>

You're asking a "how" question - great for learning processes and mechanisms!

<strong>Understanding your query:</strong>
I'm analyzing information related to: "${query}"

<strong>For detailed answers, consider asking:</strong>
• How [topic] works step-by-step
• Why [topic] is important
• What are the applications
• What are the best practices

Search Tips:
• Be specific about what aspect interests you
• Use industry-specific terms for technical topics
• Ask for examples or case studies for practical understanding

Ready to help! What would you like to know?`;
    }

    return `<strong>BISA M3 AS3M Search Results for "${query}":</strong>

I'm searching my knowledge database for information about <strong>"${query}"</strong>.

<strong>What I can help with:</strong>
• Definitions and explanations
• Historical context and background
• Current applications and uses
• Related topics and concepts
• Practical examples and case studies

<strong>Search Tips for Better Results:</strong>
1. <strong>Be specific:</strong> Instead of "animals," try "lions" or "marine mammals"
2. <strong>Use keywords:</strong> Add descriptive words related to your topic
3. <strong>Ask directly:</strong> "What is..." or "How does..." questions work best
4. <strong>Try variations:</strong> Different phrasings may yield better results

<strong>Example searches:</strong>
• "What is photosynthesis?"
• "How do computers work?"
• "Tell me about ancient Rome"
• "Explain quantum physics"

Please try a more specific search or ask about a particular topic, and I'll provide comprehensive information!`;
}

// Lightbox control functions
function openLightbox(src, caption) {
    const lb = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightboxImage');
    const lbInfo = document.getElementById('lightboxInfo');
    if (!lb || !lbImg) return;
    lbImg.src = src;
    lbImg.alt = caption || '';
    if (lbInfo) lbInfo.textContent = caption || '';
    lb.classList.add('active');
    // ensure currentGallery has src if empty
    if (!currentGallery || currentGallery.length === 0) currentGallery = [src];
    currentIndex = currentGallery.indexOf(src);
    if (currentIndex === -1) currentIndex = 0;
}

function closeLightbox() {
    const lb = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightboxImage');
    if (!lb || !lbImg) return;
    lb.classList.remove('active');
    // small delay before clearing to avoid flash when reopened
    setTimeout(() => { lbImg.src = ''; }, 200);
}

// Add some keyboard shortcuts
document.addEventListener('keydown', function(e) {
    // Ctrl/Cmd + K to focus search
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        document.getElementById('searchInput').focus();
    }
    
    // Ctrl/Cmd + Enter to send message
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        const searchInput = document.getElementById('searchInput');
        if (searchInput === document.activeElement) {
            handleSearch();
        }
    }
});

// Enhanced keyboard handling: lightbox navigation (Esc, ArrowLeft, ArrowRight)
document.addEventListener('keydown', function(e) {
    const lb = document.getElementById('lightbox');
    const active = lb && lb.classList.contains('active');
    if (!active) return; // only handle when lightbox open

    if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
        return;
    }

    if (e.key === 'ArrowLeft') {
        e.preventDefault();
        showPrevImage();
        return;
    }

    if (e.key === 'ArrowRight') {
        e.preventDefault();
        showNextImage();
        return;
    }
});

// Clear search history
function clearSearchHistory() {
    try { localStorage.removeItem('bisa_search_history'); } catch (e) {}
    renderSearchHistory();
}
