# Use the official Microsoft Playwright image
# This automatically includes the required browsers and dependencies for Linux environments
FROM mcr.microsoft.com/playwright:v1.60.0-jammy

# Set the working directory
WORKDIR /app

# Copy package metadata and install dependencies
COPY package*.json ./
RUN npm install

# Copy application source code
COPY . .

# Hugging Face Spaces automatically routes traffic to port 7860
ENV PORT=7860
EXPOSE 7860

# Start the API server
CMD ["npm", "start"]