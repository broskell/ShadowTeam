document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('team-form');
    const outputSection = document.getElementById('output-section');
    const spinner = document.getElementById('loading-spinner');
    const spinnerText = document.getElementById('spinner-text');
    const resultsContainer = document.getElementById('results-container');
    const teamTree = document.getElementById('team-tree');
    const logContainer = document.getElementById('log-container');
    const deployBtn = document.querySelector('.deploy-btn');

    // Add glitch effect on hover for the button
    deployBtn.addEventListener('mouseenter', () => {
        deployBtn.style.animation = 'glitch 0.2s linear infinite';
    });
    deployBtn.addEventListener('mouseleave', () => {
        deployBtn.style.animation = 'none';
    });

    form.addEventListener('submit', (e) => {
        e.preventDefault();
        
        // 1. Parse Inputs
        const memberListStr = document.getElementById('member-pool').value;
        const teamCount = parseInt(document.getElementById('team-count').value, 10);
        const exclusionStr = document.getElementById('exclusion-logic').value;

        // 2. Sanitize Data
        let members = memberListStr.split(',')
            .map(m => m.trim())
            .filter(m => m.length > 0);
        
        // Remove duplicates
        members = [...new Set(members)];

        if (members.length < teamCount) {
            alert('Error: Not enough members to fill the requested number of teams.');
            return;
        }

        // 3. Parse Conflicts
        const conflictMatrix = parseConflicts(exclusionStr);

        // 4. Start Deployment Sequence
        startDeployment(members, teamCount, conflictMatrix);
    });

    function parseConflicts(exclusionStr) {
        const conflicts = new Map(); // key: member, value: Set of members they can't be with
        
        const lines = exclusionStr.split('\n');
        lines.forEach(line => {
            if (line.includes('!=')) {
                const parts = line.split('!=').map(p => p.trim());
                if (parts.length === 2) {
                    const [userA, userB] = parts;
                    
                    if (!conflicts.has(userA)) conflicts.set(userA, new Set());
                    if (!conflicts.has(userB)) conflicts.set(userB, new Set());
                    
                    conflicts.get(userA).add(userB);
                    conflicts.get(userB).add(userA);
                }
            }
        });
        return conflicts;
    }

    async function startDeployment(members, teamCount, conflictMatrix) {
        // UI Reset
        outputSection.classList.remove('hidden');
        spinner.classList.remove('hidden');
        resultsContainer.classList.add('hidden');
        teamTree.innerHTML = '';
        logContainer.innerHTML = '';
        logContainer.scrollTop = 0;

        // Simulate Loading Phases
        const phases = [
            "[ \\ ] Shuffling Void...",
            "[ | ] Calculating Repulsion Fields...",
            "[ / ] FINALIZING TEAMS..."
        ];

        for (let phase of phases) {
            spinnerText.textContent = phase;
            await new Promise(resolve => setTimeout(resolve, 800));
        }

        // 5. Generate Teams
        const result = generateTeams(members, teamCount, conflictMatrix);

        spinner.classList.add('hidden');
        resultsContainer.classList.remove('hidden');

        if (result.success) {
            renderTeams(result.teams);
            renderLogs(result.logs, true);
        } else {
            renderLogs(result.logs, false);
            const errorMsg = document.createElement('div');
            errorMsg.className = 'team-group';
            errorMsg.innerHTML = `<span class="team-name" style="color: var(--text-alert);">[FAILED] DEPLOYMENT ERROR</span>
                                  <div class="team-member">Constraints too strict. Could not find a stable configuration.</div>`;
            teamTree.appendChild(errorMsg);
        }
        
    }

    function shuffle(array) {
        let currentIndex = array.length, randomIndex;
        while (currentIndex > 0) {
            randomIndex = Math.floor(Math.random() * currentIndex);
            currentIndex--;
            [array[currentIndex], array[randomIndex]] = [array[randomIndex], array[currentIndex]];
        }
        return array;
    }

    function generateTeams(members, teamCount, conflictMatrix) {
        let logs = [];
        logs.push({ type: 'info', msg: `Initializing generation for ${members.length} members into ${teamCount} teams...` });
        
        const MAX_RETRIES = 100; // Prevent infinite loops
        let attempt = 0;

        while (attempt < MAX_RETRIES) {
            attempt++;
            let currentLogs = [];
            
            // Start fresh for this attempt
            let shuffledMembers = shuffle([...members]);
            let teams = Array.from({ length: teamCount }, () => []);
            let success = true;

            // Distribute base sizes
            const baseSize = Math.floor(members.length / teamCount);
            const extraCount = members.length % teamCount;
            let targetSizes = Array(teamCount).fill(baseSize);
            for(let i=0; i<extraCount; i++) targetSizes[i]++;

            // Attempt to assign everyone
            for (let member of shuffledMembers) {
                let assigned = false;
                
                // Try to find a valid team for this member
                // Shuffle team indices to not bias earlier teams when constraints allow flexibility
                let teamIndices = shuffle(Array.from({length: teamCount}, (_, i) => i));

                for (let i of teamIndices) {
                    if (teams[i].length < targetSizes[i]) {
                        
                        // Check conflicts
                        let hasConflict = false;
                        let conflictingMember = null;
                        
                        if (conflictMatrix.has(member)) {
                            const memberConflicts = conflictMatrix.get(member);
                            for (let currentTeamMember of teams[i]) {
                                if (memberConflicts.has(currentTeamMember)) {
                                    hasConflict = true;
                                    conflictingMember = currentTeamMember;
                                    break;
                                }
                            }
                        }

                        if (!hasConflict) {
                            teams[i].push(member);
                            assigned = true;
                            // Only log conflicts we actively avoided, not every successful placement (too noisy)
                            break;
                        } else {
                             currentLogs.push({ type: 'info', msg: `Collision avoided: [${member}] cannot join Team ${i+1} due to [${conflictingMember}].`});
                        }
                    }
                }

                if (!assigned) {
                    // Failed to assign this member to any team without violating constraints or sizes
                    currentLogs.push({ type: 'error', msg: `Critical failure: Unable to place [${member}] in any team on attempt ${attempt}.` });
                    success = false;
                    break;
                }
            }

            if (success) {
                // We found a valid configuration!
                logs = logs.concat(currentLogs);
                
                // Add final verification logs for all defined constraints
                conflictMatrix.forEach((conflicts, userA) => {
                     conflicts.forEach(userB => {
                         // Only log once per pair (avoid A!=B and B!=A duplicates)
                         if (userA < userB) {
                             logs.push({ type: 'success', msg: `Repulsion Field Verified: [${userA}] != [${userB}] constraints upheld.` });
                         }
                     });
                });

                logs.push({ type: 'success', msg: `Mission deployed successfully on attempt ${attempt}.` });
                return { success: true, teams, logs };
            }
        }
        
        logs.push({ type: 'error', msg: `Failed to find a valid configuration after ${MAX_RETRIES} attempts. Conflict matrix may be impossible.` });
        return { success: false, logs, teams: [] };
    }

    function renderTeams(teams) {
        // Greek alphabet for team names
        const teamNames = ["Alpha", "Beta", "Omega", "Delta", "Sigma", "Gamma", "Zeta", "Theta"];
        
        teams.forEach((teamMembers, index) => {
            const name = teamNames[index % teamNames.length] + (index >= teamNames.length ? `-${Math.floor(index/teamNames.length)+1}` : '');
            
            const groupDiv = document.createElement('div');
            groupDiv.className = 'team-group';
            
            const titleSpan = document.createElement('span');
            titleSpan.className = 'team-name';
            titleSpan.textContent = `Team-${name}`;
            groupDiv.appendChild(titleSpan);

            teamMembers.forEach((member, mIndex) => {
                const memberDiv = document.createElement('div');
                memberDiv.className = `team-member ${mIndex === 0 ? 'leader' : ''}`;
                
                const branch = document.createElement('span');
                branch.className = 'tree-branch';
                branch.textContent = mIndex === teamMembers.length - 1 ? '└── ' : '├── ';
                
                memberDiv.appendChild(branch);
                memberDiv.appendChild(document.createTextNode(`${member} ${mIndex === 0 ? '(Leader)' : ''}`));
                
                groupDiv.appendChild(memberDiv);
            });

            teamTree.appendChild(groupDiv);
        });
    }

    function renderLogs(logs, success) {
        logs.forEach(log => {
            const logDiv = document.createElement('div');
            logDiv.className = `log-entry ${log.type}`;
            
            let icon = '>';
            if (log.type === 'success') icon = '[OK]';
            if (log.type === 'error') icon = '[ERR]';
            if (log.type === 'info') icon = '[INFO]';

            logDiv.innerHTML = `<span class="icon">${icon}</span> <span>${log.msg}</span>`;
            logContainer.appendChild(logDiv);
        });
        
        logContainer.scrollTop = logContainer.scrollHeight;
    }
});
