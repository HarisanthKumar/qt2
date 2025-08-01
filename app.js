// Database setup using IndexedDB
let db;
const DB_NAME = 'StudyQuestionTracker';
const DB_VERSION = 1;
const CHAPTERS_STORE = 'chapters';
const QUESTIONS_STORE = 'questions';
const REVIEWS_STORE = 'reviews';

// Initialize the database
function initDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        
        request.onerror = (event) => {
            console.error('Database error:', event.target.error);
            reject('Database error');
        };
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            
            // Create chapters store
            if (!db.objectStoreNames.contains(CHAPTERS_STORE)) {
                const chaptersStore = db.createObjectStore(CHAPTERS_STORE, { keyPath: 'id', autoIncrement: true });
                chaptersStore.createIndex('name', 'name', { unique: false });
            }
            
            // Create questions store
            if (!db.objectStoreNames.contains(QUESTIONS_STORE)) {
                const questionsStore = db.createObjectStore(QUESTIONS_STORE, { keyPath: 'id', autoIncrement: true });
                questionsStore.createIndex('chapterId', 'chapterId', { unique: false });
                questionsStore.createIndex('difficulty', 'difficulty', { unique: false });
                questionsStore.createIndex('nextReviewDate', 'nextReviewDate', { unique: false });
            }
            
            // Create reviews store
            if (!db.objectStoreNames.contains(REVIEWS_STORE)) {
                const reviewsStore = db.createObjectStore(REVIEWS_STORE, { keyPath: 'id', autoIncrement: true });
                reviewsStore.createIndex('questionId', 'questionId', { unique: false });
                reviewsStore.createIndex('date', 'date', { unique: false });
            }
        };
        
        request.onsuccess = (event) => {
            db = event.target.result;
            console.log('Database initialized');
            resolve(db);
            
            // Load initial data
            loadChapters();
            loadTodaysQuestions();
            updateStats();
        };
    });
}

// Generic function to add data to a store
function addToStore(storeName, data) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        const request = store.add(data);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = (event) => reject(event.target.error);
    });
}

// Generic function to get all data from a store
function getAllFromStore(storeName, indexName, range) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readonly');
        const store = transaction.objectStore(storeName);
        const index = indexName ? store.index(indexName) : store;
        const request = index.getAll(range);
        
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = (event) => reject(event.target.error);
    });
}

// Generic function to get a single item from a store
function getFromStore(storeName, id) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readonly');
        const store = transaction.objectStore(storeName);
        const request = store.get(id);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = (event) => reject(event.target.error);
    });
}

// Generic function to update data in a store
function updateInStore(storeName, id, updates) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        const getRequest = store.get(id);
        
        getRequest.onsuccess = () => {
            const data = getRequest.result;
            if (!data) {
                reject('Item not found');
                return;
            }
            
            const updatedData = { ...data, ...updates };
            const putRequest = store.put(updatedData);
            
            putRequest.onsuccess = () => resolve(updatedData);
            putRequest.onerror = (event) => reject(event.target.error);
        };
        
        getRequest.onerror = (event) => reject(event.target.error);
    });
}

// Chapter functions
async function addChapter(name, subject) {
    const chapter = { name, subject, createdAt: new Date() };
    const id = await addToStore(CHAPTERS_STORE, chapter);
    return { id, ...chapter };
}

async function loadChapters() {
    const chapters = await getAllFromStore(CHAPTERS_STORE);
    const chapterList = document.getElementById('chapter-list');
    
    // Clear existing chapters (except the first two items)
    while (chapterList.children.length > 2) {
        chapterList.removeChild(chapterList.lastChild);
    }
    
    // Add chapters to the sidebar
    chapters.forEach(chapter => {
        const li = document.createElement('li');
        li.className = 'nav-item';
        li.innerHTML = `
            <a href="#" class="nav-link" data-filter="chapter" data-chapter-id="${chapter.id}">
                <i class="bi bi-bookmark"></i> ${chapter.name}
            </a>
        `;
        chapterList.appendChild(li);
    });
    
    // Add event listeners to chapter links
    document.querySelectorAll('[data-filter="chapter"]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const chapterId = parseInt(link.getAttribute('data-chapter-id'));
            loadQuestionsByChapter(chapterId);
            
            // Update active state
            document.querySelectorAll('#chapter-list .nav-link').forEach(item => {
                item.classList.remove('active');
            });
            link.classList.add('active');
        });
    });
}

// Question functions
async function addQuestion(text, chapterId, imageFile = null) {
    let imagePath = null;
    
    if (imageFile) {
        imagePath = await saveImageToFilesystem(imageFile);
    }
    
    // Set initial next review date (spaced repetition logic)
    const nextReviewDate = new Date();
    nextReviewDate.setDate(nextReviewDate.getDate() + 1); // Review next day
    
    const question = {
        text,
        chapterId,
        imagePath,
        difficulty: 50,
        timesReviewed: 0,
        lastReviewed: null,
        nextReviewDate,
        createdAt: new Date()
    };
    
    const id = await addToStore(QUESTIONS_STORE, question);
    return { id, ...question };
}

async function saveImageToFilesystem(imageFile) {
    return new Promise((resolve) => {
        // In a real app, you might want to use the File System Access API
        // For simplicity, we'll just store the file name
        const fileName = `image_${Date.now()}_${imageFile.name}`;
        resolve(fileName);
    });
}

async function loadQuestionsByChapter(chapterId) {
    const questions = await getAllFromStore(QUESTIONS_STORE, 'chapterId', chapterId);
    displayQuestions(questions);
}

async function loadTodaysQuestions() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    const range = IDBKeyRange.bound(today, tomorrow);
    const questions = await getAllFromStore(QUESTIONS_STORE, 'nextReviewDate', range);
    
    document.getElementById('review-count').textContent = `${questions.length} ${questions.length === 1 ? 'question' : 'questions'}`;
    displayQuestions(questions);
}

function displayQuestions(questions) {
    const questionList = document.getElementById('question-list');
    questionList.innerHTML = '';
    
    if (questions.length === 0) {
        questionList.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-journal-x"></i>
                <p>No questions found</p>
                <p class="text-muted">Try adjusting your filters or upload some questions</p>
            </div>
        `;
        return;
    }
    
    // Apply difficulty filters
    const showEasy = document.getElementById('filter-easy').checked;
    const showMedium = document.getElementById('filter-medium').checked;
    const showHard = document.getElementById('filter-hard').checked;
    
    const filteredQuestions = questions.filter(question => {
        if (question.difficulty < 40 && showEasy) return true;
        if (question.difficulty >= 40 && question.difficulty < 70 && showMedium) return true;
        if (question.difficulty >= 70 && showHard) return true;
        return false;
    });
    
    if (filteredQuestions.length === 0) {
        questionList.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-filter-circle"></i>
                <p>No questions match your filters</p>
                <p class="text-muted">Try adjusting the difficulty filters</p>
            </div>
        `;
        return;
    }
    
    filteredQuestions.forEach((question, index) => {
        const difficultyClass = 
            question.difficulty < 40 ? 'easy' : 
            question.difficulty < 70 ? 'medium' : 'hard';
        
        const difficultyText = 
            question.difficulty < 40 ? 'Easy' : 
            question.difficulty < 70 ? 'Medium' : 'Hard';
        
        const card = document.createElement('div');
        card.className = `question-card card ${difficultyClass}`;
        card.innerHTML = `
            <div class="card-body">
                <div class="d-flex justify-content-between align-items-start">
                    <h5 class="card-title">Question #${index + 1}</h5>
                    <span class="badge ${difficultyClass === 'easy' ? 'bg-success' : difficultyClass === 'medium' ? 'bg-warning' : 'bg-danger'}">
                        ${difficultyText}
                    </span>
                </div>
                <p class="card-text">${question.text}</p>
                ${question.imagePath ? `<img src="images/${question.imagePath}" class="img-fluid mb-2" alt="Question image" onerror="this.style.display='none'">` : ''}
                <div class="timer mb-2">Time: <span class="question-timer" data-question-id="${question.id}">00:00</span></div>
                <textarea class="form-control mb-2 answer-input" data-question-id="${question.id}" placeholder="Your answer..."></textarea>
                <div class="d-flex flex-wrap">
                    <button class="btn btn-sm btn-outline-primary show-answer-btn" data-question-id="${question.id}">
                        <i class="bi bi-eye"></i> Show Answer
                    </button>
                    <button class="btn btn-sm btn-success correct-btn" data-question-id="${question.id}">
                        <i class="bi bi-check-circle"></i> Correct
                    </button>
                    <button class="btn btn-sm btn-danger incorrect-btn" data-question-id="${question.id}">
                        <i class="bi bi-x-circle"></i> Incorrect
                    </button>
                    <button class="btn btn-sm btn-outline-secondary skip-btn" data-question-id="${question.id}">
                        <i class="bi bi-skip-forward"></i> Skip
                    </button>
                </div>
                <div class="review-history mt-2">
                    <small>
                        Reviewed ${question.timesReviewed} ${question.timesReviewed === 1 ? 'time' : 'times'}
                        ${question.lastReviewed ? `| Last: ${new Date(question.lastReviewed).toLocaleDateString()}` : ''}
                    </small>
                </div>
            </div>
        `;
        questionList.appendChild(card);
        
        // Start timer for this question
        startTimer(question.id);
    });
    
    // Add event listeners to buttons
    addQuestionEventListeners();
}

function addQuestionEventListeners() {
    // Correct button
    document.querySelectorAll('.correct-btn').forEach(button => {
        button.addEventListener('click', async () => {
            const questionId = parseInt(button.getAttribute('data-question-id'));
            const timeTaken = getElapsedTime(questionId);
            
            // Record review
            await recordReview(questionId, true, timeTaken);
            
            // Update question difficulty and next review date
            await updateQuestionAfterReview(questionId, true);
            
            // Remove the question card
            button.closest('.question-card').remove();
            
            // Update the review count
            const currentCount = parseInt(document.getElementById('review-count').textContent);
            document.getElementById('review-count').textContent = `${currentCount - 1} ${currentCount - 1 === 1 ? 'question' : 'questions'}`;
        });
    });
    
    // Incorrect button
    document.querySelectorAll('.incorrect-btn').forEach(button => {
        button.addEventListener('click', async () => {
            const questionId = parseInt(button.getAttribute('data-question-id'));
            const timeTaken = getElapsedTime(questionId);
            
            // Record review
            await recordReview(questionId, false, timeTaken);
            
            // Update question difficulty and next review date
            await updateQuestionAfterReview(questionId, false);
            
            // Remove the question card
            button.closest('.question-card').remove();
            
            // Update the review count
            const currentCount = parseInt(document.getElementById('review-count').textContent);
            document.getElementById('review-count').textContent = `${currentCount - 1} ${currentCount - 1 === 1 ? 'question' : 'questions'}`;
        });
    });
    
    // Skip button
    document.querySelectorAll('.skip-btn').forEach(button => {
        button.addEventListener('click', () => {
            const questionId = parseInt(button.getAttribute('data-question-id'));
            resetTimer(questionId);
        });
    });
    
    // Show answer button
    document.querySelectorAll('.show-answer-btn').forEach(button => {
        button.addEventListener('click', () => {
            alert("In a full implementation, this would show the answer or solution.");
        });
    });
}

// Timer functions
const timers = {};

function startTimer(questionId) {
    if (!timers[questionId]) {
        timers[questionId] = {
            startTime: Date.now(),
            interval: setInterval(() => {
                const elapsed = Math.floor((Date.now() - timers[questionId].startTime) / 1000);
                const minutes = Math.floor(elapsed / 60).toString().padStart(2, '0');
                const seconds = (elapsed % 60).toString().padStart(2, '0');
                document.querySelector(`.question-timer[data-question-id="${questionId}"]`).textContent = `${minutes}:${seconds}`;
            }, 1000)
        };
    }
}

function getElapsedTime(questionId) {
    if (timers[questionId]) {
        clearInterval(timers[questionId].interval);
        const elapsed = Math.floor((Date.now() - timers[questionId].startTime) / 1000);
        delete timers[questionId];
        return elapsed;
    }
    return 0;
}

function resetTimer(questionId) {
    if (timers[questionId]) {
        clearInterval(timers[questionId].interval);
        delete timers[questionId];
    }
    startTimer(questionId);
    document.querySelector(`.question-timer[data-question-id="${questionId}"]`).textContent = '00:00';
}

// Review functions
async function recordReview(questionId, correct, timeTaken) {
    const review = {
        questionId,
        correct,
        timeTaken,
        date: new Date()
    };
    
    await addToStore(REVIEWS_STORE, review);
    return review;
}

async function updateQuestionAfterReview(questionId, correct) {
    // Get the question
    const question = await getFromStore(QUESTIONS_STORE, questionId);
    if (!question) return;
    
    // Calculate new difficulty
    const timeScore = Math.min((question.timeTaken || timeTaken) / 300, 1); // 5 minutes max
    const accuracyScore = correct ? 0 : 1;
    const newDifficulty = Math.round((timeScore * 0.6 + accuracyScore * 0.4) * 100);
    
    // Determine next review date based on spaced repetition
    const timesReviewed = question.timesReviewed + 1;
    let daysToAdd = 1;
    
    if (correct) {
        if (timesReviewed === 1) daysToAdd = 1;
        else if (timesReviewed === 2) daysToAdd = 3;
        else if (timesReviewed === 3) daysToAdd = 7;
        else if (timesReviewed === 4) daysToAdd = 14;
        else daysToAdd = 30;
    } else {
        daysToAdd = 1; // Review again tomorrow if incorrect
    }
    
    const nextReviewDate = new Date();
    nextReviewDate.setDate(nextReviewDate.getDate() + daysToAdd);
    
    // Update the question
    await updateInStore(QUESTIONS_STORE, questionId, {
        difficulty: newDifficulty,
        timesReviewed,
        lastReviewed: new Date(),
        nextReviewDate
    });
    
    // Update stats
    updateStats();
}

// Stats functions
async function updateStats() {
    // Get all reviews for the last 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    sevenDaysAgo.setHours(0, 0, 0, 0);
    
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    
    const range = IDBKeyRange.bound(sevenDaysAgo, today);
    const reviews = await getAllFromStore(REVIEWS_STORE, 'date', range);
    
    // Group by day
    const reviewCountByDay = {};
    const questionCountByDay = {};
    
    // Initialize with empty data for the last 7 days
    for (let i = 6; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toLocaleDateString(undefined, { weekday: 'short' });
        reviewCountByDay[dateStr] = 0;
        questionCountByDay[dateStr] = 0;
    }
    
    // Count reviews per day
    reviews.forEach(review => {
        const date = new Date(review.date);
        const dateStr = date.toLocaleDateString(undefined, { weekday: 'short' });
        reviewCountByDay[dateStr]++;
    });
    
    // Get all questions created in the last 7 days
    const questions = await getAllFromStore(QUESTIONS_STORE);
    questions.forEach(question => {
        const date = new Date(question.createdAt);
        if (date >= sevenDaysAgo) {
            const dateStr = date.toLocaleDateString(undefined, { weekday: 'short' });
            questionCountByDay[dateStr]++;
        }
    });
    
    // Update charts
    updateDailyProgressChart(questionCountByDay, reviewCountByDay);
    updateReviewHistoryChart(questionCountByDay, reviewCountByDay);
}

function updateDailyProgressChart(questionCountByDay, reviewCountByDay) {
    const ctx = document.getElementById('dailyProgressChart').getContext('2d');
    
    // Destroy previous chart if it exists
    if (window.dailyChart) {
        window.dailyChart.destroy();
    }
    
    const today = new Date().toLocaleDateString(undefined, { weekday: 'short' });
    const newQuestions = questionCountByDay[today] || 0;
    const reviews = reviewCountByDay[today] || 0;
    
    // Calculate max value for y-axis with some padding
    const maxValue = Math.max(newQuestions, reviews, 5);
    
    window.dailyChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['New Questions', 'Questions Reviewed'],
            datasets: [{
                label: today,
                data: [newQuestions, reviews],
                backgroundColor: ['#4e73df', '#1cc88a'],
                borderColor: ['#2e59d9', '#17a673'],
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { 
                    beginAtZero: true,
                    max: maxValue,
                    ticks: {
                        stepSize: Math.max(1, Math.ceil(maxValue / 5))
                    },
                    grid: {
                        display: true,
                        color: "rgba(0, 0, 0, 0.05)"
                    }
                },
                x: {
                    grid: {
                        display: false
                    }
                }
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: "rgb(255,255,255)",
                    bodyColor: "#858796",
                    titleMarginBottom: 10,
                    titleColor: '#6e707e',
                    titleFontSize: 14,
                    borderColor: '#dddfeb',
                    borderWidth: 1,
                    padding: 15,
                    displayColors: false
                }
            }
        }
    });
}

function updateReviewHistoryChart(questionCountByDay, reviewCountByDay) {
    const ctx = document.getElementById('reviewHistoryChart').getContext('2d');
    
    // Destroy previous chart if it exists
    if (window.historyChart) {
        window.historyChart.destroy();
    }
    
    const labels = Object.keys(questionCountByDay);
    const questionData = labels.map(label => questionCountByDay[label]);
    const reviewData = labels.map(label => reviewCountByDay[label]);
    
    // Calculate max value for y-axis with some padding
    const maxQuestions = Math.max(...questionData, 0);
    const maxReviews = Math.max(...reviewData, 0);
    const maxValue = Math.max(maxQuestions, maxReviews, 5);
    
    window.historyChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'New Questions',
                    data: questionData,
                    borderColor: '#4e73df',
                    backgroundColor: 'rgba(78, 115, 223, 0.05)',
                    tension: 0.3,
                    fill: true,
                    borderWidth: 2
                },
                {
                    label: 'Questions Reviewed',
                    data: reviewData,
                    borderColor: '#1cc88a',
                    backgroundColor: 'rgba(28, 200, 138, 0.05)',
                    tension: 0.3,
                    fill: true,
                    borderWidth: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { 
                    beginAtZero: true,
                    max: maxValue,
                    ticks: {
                        stepSize: Math.max(1, Math.ceil(maxValue / 5))
                    },
                    grid: {
                        display: true,
                        color: "rgba(0, 0, 0, 0.05)"
                    }
                },
                x: {
                    grid: {
                        display: false
                    }
                }
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        usePointStyle: true,
                        padding: 20
                    }
                },
                tooltip: {
                    backgroundColor: "rgb(255,255,255)",
                    bodyColor: "#858796",
                    titleMarginBottom: 10,
                    titleColor: '#6e707e',
                    titleFontSize: 14,
                    borderColor: '#dddfeb',
                    borderWidth: 1,
                    padding: 15,
                    displayColors: false
                }
            }
        }
    });
}

// File upload handling
function setupFileUpload() {
    const uploadArea = document.getElementById('upload-area');
    const fileInput = document.getElementById('screenshot-upload');
    
    // Handle drag and drop
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    
    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });
    
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        
        if (e.dataTransfer.files.length) {
            handleFiles(e.dataTransfer.files);
        }
    });
    
    // Handle file input change
    fileInput.addEventListener('change', () => {
        if (fileInput.files.length) {
            handleFiles(fileInput.files);
        }
    });
}

async function handleFiles(files) {
    const uploadProgress = document.getElementById('upload-progress');
    uploadProgress.innerHTML = '';
    
    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        if (!file.type.match('image.*')) {
            continue;
        }
        
        const progressDiv = document.createElement('div');
        progressDiv.className = 'mb-2';
        progressDiv.innerHTML = `
            <div class="d-flex justify-content-between">
                <span>${file.name}</span>
                <span class="status">Processing...</span>
            </div>
            <div class="progress">
                <div class="progress-bar" role="progressbar" style="width: 0%"></div>
            </div>
        `;
        uploadProgress.appendChild(progressDiv);
        
        const progressBar = progressDiv.querySelector('.progress-bar');
        const statusSpan = progressDiv.querySelector('.status');
        
        // Simulate processing (in a real app, you'd do OCR here)
        for (let p = 0; p <= 100; p += 10) {
            await new Promise(resolve => setTimeout(resolve, 100));
            progressBar.style.width = `${p}%`;
            
            if (p === 100) {
                statusSpan.textContent = 'Uploaded';
                
                // Create a question from the image
                const chapterSelect = document.querySelector('#chapter-list .nav-link.active');
                const chapterId = chapterSelect?.getAttribute('data-chapter-id');
                
                if (!chapterId) {
                    alert('Please select a chapter first');
                    return;
                }
                
                // For demo purposes, we'll just use a placeholder text
                await addQuestion(`Question from image: ${file.name}`, parseInt(chapterId), file);
                
                // Reload questions
                loadTodaysQuestions();
                updateStats();
            }
        }
    }
}

// Chapter modal handling
function setupChapterModal() {
    const modal = new bootstrap.Modal(document.getElementById('chapterModal'));
    
    document.getElementById('add-chapter-btn').addEventListener('click', () => {
        modal.show();
    });
    
    document.getElementById('save-chapter-btn').addEventListener('click', async () => {
        const name = document.getElementById('chapter-name').value;
        const subject = document.getElementById('chapter-subject').value;
        
        if (!name || !subject) {
            alert('Please fill in all fields');
            return;
        }
        
        await addChapter(name, subject);
        modal.hide();
        
        // Clear inputs
        document.getElementById('chapter-name').value = '';
        document.getElementById('chapter-subject').value = '';
    });
}

// Filter event listeners
function setupFilters() {
    document.getElementById('filter-easy').addEventListener('change', loadTodaysQuestions);
    document.getElementById('filter-medium').addEventListener('change', loadTodaysQuestions);
    document.getElementById('filter-hard').addEventListener('change', loadTodaysQuestions);
}

// Navigation event listeners
function setupNavigation() {
    document.querySelector('[data-filter="all"]').addEventListener('click', (e) => {
        e.preventDefault();
        // In a full implementation, this would load all questions
        alert("All questions view would be implemented here");
    });
    
    document.querySelector('[data-filter="today"]').addEventListener('click', (e) => {
        e.preventDefault();
        loadTodaysQuestions();
        
        // Update active state
        document.querySelectorAll('#chapter-list .nav-link').forEach(item => {
            item.classList.remove('active');
        });
        e.target.classList.add('active');
    });
}

// Initialize the app
document.addEventListener('DOMContentLoaded', async () => {
    await initDB();
    setupFileUpload();
    setupChapterModal();
    setupFilters();
    setupNavigation();
    
    // Set default active tab
    document.querySelector('[data-filter="today"]').classList.add('active');
});