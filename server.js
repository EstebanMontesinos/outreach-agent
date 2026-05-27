const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '4mb' }));
app.use(express.static('public'));
//This is just importing the libraries and configuring Express

async function callClaude(messages) {
    const fetch = (...args) => import('node-fetch').then(({default: f}) => f(...args));
    
    const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-api-key': process.env.ANTHROPIC_API_KEY,
            'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 4000,
            tools: [{ type: "web_search_20250305", name: "web_search" }],
            messages: messages
        })
    });
    
    return await response.json();
}
//This function is responsible for making a POST request to the Anthropic API to get a response from the Claude model. It takes an array of messages as input and returns the response from the API.

async function runAgent(jobUrl, jobDescription) {
    
    // This is the conversation history — it grows with each loop
    const messages = [
        {
            role: 'user',
            content: `You are a job outreach research agent. 
            
Your goal is to help a job applicant named Esteban reach out to the right person at a company.

Here is the job information:
URL: ${jobUrl}
Description: ${jobDescription}

Please do the following:
1. Research the company — what do they do, their size, culture, tech stack
2. Figure out who the likely hiring manager is for this role
3. Find their LinkedIn search terms so Esteban can find them easily
4. Draft a personalized outreach message from Esteban

About Esteban:
- Senior Automation & AI Engineer with 6+ years experience
- Built enterprise automation systems at Solairus Aviation cutting a reporting process from 2 weeks to 6 hours
- Expert in RPA, API integrations, data pipelines, AI-assisted workflows
- Looking for remote opportunities
- Personal site: estebanmontesinos.org

Use web search to research the company thoroughly before drafting anything.`
        }
    ];

    let response = await callClaude(messages);
    
    // The agent loop
    while (response.stop_reason === 'tool_use') {
        
        // Add Claude's response to conversation history
        messages.push({ role: 'assistant', content: response.content });
        
        // Find all tool use blocks
        const toolUses = response.content.filter(b => b.type === 'tool_use');
        
        // Build tool results to send back
        const toolResults = toolUses.map(toolUse => ({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: 'Search executed' // Anthropic handles web search results automatically
        }));
        
        // Send results back to Claude
        messages.push({ role: 'user', content: toolResults });
        
        // Call Claude again
        response = await callClaude(messages);
    }
    
    // When loop ends Claude is done — extract the final text
    const finalAnswer = response.content
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join('\n');
        
    return finalAnswer;
}
// This function runs the agent loop. It starts by initializing the conversation with a system prompt that includes the job information and instructions for the agent. It then enters a loop where it calls the Claude API, checks if Claude has used any tools (like web search), and if so, it adds the tool results back into the conversation and calls Claude again. The loop continues until Claude indicates that it is done, at which point it extracts and returns the final answer.
//The key thing to notice is that messages array it grows every loop. That's how Claude remembers what it already searched for and what it found. That array is the agent's memory.

app.post('/research', async (req, res) => {
    const { jobUrl, jobDescription } = req.body;
    
    if (!jobUrl && !jobDescription) {
        return res.status(400).json({ error: 'Please provide a job URL or description' });
    }
    
    if (!process.env.ANTHROPIC_API_KEY) {
        return res.status(500).json({ error: 'ANTHROPIC_API_KEY not set in .env file' });
    }
    
    try {
        console.log('🤖 Agent starting research...');
        const result = await runAgent(jobUrl || '', jobDescription || '');
        console.log('✅ Agent finished!');
        res.json({ result });
    } catch (err) {
        console.error('Agent error:', err);
        res.status(500).json({ error: err.message });
    }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`\n🤖 Outreach Agent running at http://localhost:${PORT}\n`);
});
// This sets up an Express route at /research that accepts POST requests with a job URL and description. It validates the input and then calls the runAgent function to execute the agent loop. Finally, it starts the server on the specified port.
