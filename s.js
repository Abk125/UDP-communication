const dgram = require('dgram');
const crypto = require('crypto');
const readline = require('readline');

const server = dgram.createSocket('udp4');
const PORT = 12345;
const HOST = 'localhost';
const rl = readline.createInterface({
   input: process.stdin,
  output: process.stdout,
});

// وضعیت‌ها و داده‌ها
let chatEnabled = true;
let serverRunning = true;
const requestQueue = [];
let isProcessingQueue = false;
const messageBuffer = [];
let chatstatus=true
// رمزنگاری
const algorithm = 'aes-256-cbc';
const key = Buffer.from('12345678901234567890123456789012'); // 32 بایت
const iv = Buffer.from('1234567890123456'); // 16 بایت

function encrypt(text) {
  const cipher = crypto.createCipheriv(algorithm, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return encrypted;
}

function decrypt(encryptedText) {
  const decipher = crypto.createDecipheriv(algorithm, key, iv);
  let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

// مدیریت درخواست‌ها
function processRequestQueue() {
  if (isProcessingQueue || requestQueue.length === 0) return;

  isProcessingQueue = true;
  const { clientId, requestHandler } = requestQueue.shift();

  console.log(`Processing request from ${clientId}...`);
  requestHandler(() => {
    console.log(`Request from ${clientId} completed.`);
    isProcessingQueue = false;
    processRequestQueue();

    if (requestQueue.length === 0) {
      chatEnabled = true;
      console.log('Chat display re-enabled.');
      displayBufferedMessages();
    }
  });
}

// ذخیره و نمایش پیام‌ها
function displayBufferedMessages() {
  while (messageBuffer.length > 0) {
    console.log(messageBuffer.shift());
  }
}

function bufferMessage(message) {
  messageBuffer.push(message);
}

rl.on('line', (line) => {
  const command = line.trim();
  if (command === 'off') {
    chatEnabled = false;
    console.log('Chat display turned off.');
  } else if (command === 'on') {
    chatEnabled = true;
    console.log('Chat display turned on.');
    displayBufferedMessages();
  } else if (command === 'shutdown') {
    startLoading('Shutting down server...');
    serverRunning = false;

   sendmass('f.');

    setTimeout(() => {
      server.close(() => {
        stopLoading('Server has been shut down.');
        process.exit();
      });
    }, 2000);
  }
  else if(command==='dis'){
    console.log('chat disabled !!!')
    chatstatus=false
  }
  else if(command==='ena'){
    console.log('chat enabled !!!')
    chatstatus=true
  }
  else if(command==='help'){
    console.log(`
Available Commands:
-------------------
1. on
   - Description: Turns the chat display ON.
   - Example: Type "on" and press Enter to enable chat display.

2. off
   - Description: Turns the chat display OFF.
   - Example: Type "off" and press Enter to disable chat display.

3. shutdown
   - Description: Gracefully shuts down the server after notifying all clients.
   - Example: Type "shutdown" and press Enter to stop the server.

4. dis
   - Description: Disables the chat functionality (chat disabled).
   - Example: Type "dis" and press Enter to disable chat.

5. ena
   - Description: Enables the chat functionality (chat enabled).
   - Example: Type "ena" and press Enter to enable chat.

6. help
   - Description: Displays this help message.
   - Example: Type "help" and press Enter to see all available commands.
-------------------
`);

  }
});

// مدیریت پیام‌ها
const clients = new Map();
server.on('message', (msg, rinfo) => {
  stopLoading();
  if (!serverRunning) return;

  const decryptedMessage = decrypt(msg.toString());
  const clientId = `${rinfo.address}:${rinfo.port}`;
  
  if(decryptedMessage.includes('get')) {
    requestQueue.push({
      clientId,
      requestHandler: (done) => {
        rl.question(`client ${clientId} request in send file client : ${decryptedMessage.replace('get', '').trim()} (yes/no): `, (response) => {
          if (response.toLowerCase() === 'yes') { 
            const ip = sendfile(decryptedMessage.replace('get', '').trim());

            server.send(ip, rinfo.port, rinfo.address, (err) => {
              if (err) console.error('Error sending exit confirmation:', err);
              done();

            });
          } else {
            server.send(encrypt('send:no'), rinfo.port, rinfo.address);
            done();

          }
        });
      }
    });
    chatEnabled = false;
    console.log('Chat display disabled while processing requests.');
    processRequestQueue();
    return;
  }

  if (decryptedMessage === 'fast off') {
    console.log(`!!!! Client ${clients.get(clientId).name} | ${clientId} fast shutdown !!!!`);
    console.log(`Client ${clientId} removed from the list.`);
    clients.delete(clientId);

  } else {
    if (decryptedMessage === 'exit_request') {
      requestQueue.push({
        clientId,
        requestHandler: (done) => {
          rl.question('Approve exit request? (yes/no): ', (response) => {
            if (response.toLowerCase() === 'yes') {
              console.log(`Client ${clients.get(clientId).name} | ${clientId} removed from the list.`);
              clients.delete(clientId);

              const encryptedExitConfirmed = Buffer.from(encrypt('exit_confirmed'));
              server.send(encryptedExitConfirmed, rinfo.port, rinfo.address, (err) => {
                if (err) console.error('Error sending exit confirmation:', err);
              });
            } else {
              const encryptedExitDenied = Buffer.from(encrypt('exit_denied'));
              server.send(encryptedExitDenied, rinfo.port, rinfo.address, (err) => {
                if (err) console.error('Error sending exit denial:', err);
              });
            }
            done();
          });
        },
      });
      chatEnabled = false;
      console.log('Chat display disabled while processing requests.');
      processRequestQueue();
      return;
    }

    if (!clients.has(clientId)) {
      clients.set(clientId, { address: rinfo.address, port: rinfo.port, name: decryptedMessage });
      console.log(`New client connected: ${decryptedMessage} | (${rinfo.address}:${rinfo.port})`);
      return;
    }
    if (chatstatus) {

    const senderName = clients.get(clientId).name;
    const messageWithSender = `${senderName}: ${decryptedMessage}`;

    if (chatEnabled) {
      console.log(messageWithSender);
    } else {
      bufferMessage(messageWithSender);
    }
      sendmass(messageWithSender,clientId);
    }else{
      const encryptedMessage = Buffer.from(encrypt('!!! Chat is disabled by the server !!!'));

      server.send(encryptedMessage, rinfo.port, rinfo.address)
    }

  }
});

// راه‌اندازی سرور
server.bind(PORT, HOST, () => {
  
  startLoading(`Server listening on ${HOST}:${PORT}`);
});

let loadingInterval;
function startLoading(input) {
  const loadingAnimation = ['|', '/', '-', '\\'];
  let index = 0;
  loadingInterval = setInterval(() => {
    process.stdout.write(`\r ${loadingAnimation[index]} ${input}`);
    index = (index + 1) % loadingAnimation.length;
  }, 200);
}

function stopLoading(input) {
  if (input != null) {
    process.stdout.write(`\r${input}\n`);
  }
  clearInterval(loadingInterval);
}

function sendfile(name) {
  const clientInfo = Array.from(clients.values()).find(client => client.name === name);
  if (clientInfo) {
    const { address, port } = clientInfo;
    const m = JSON.stringify({ ip: address, ports: port });
    const encryptedipport = Buffer.from(encrypt(`yes${m}`));
    return encryptedipport;
  } else {
    console.error(`!!! Client with name ${name} not found. !!!`);
    return Buffer.from(encrypt('send:no'));
  }
}
function sendmass(messageWithSender,clientId){
  const encryptedMessage = Buffer.from(encrypt(messageWithSender));
  for (const [id, client] of clients.entries()) {
    if (id !== clientId) {
      server.send(encryptedMessage, client.port, client.address, (err) => {
        if (err) console.log(`Error sending to ${id}:`, err);
      });
    }
  }
}