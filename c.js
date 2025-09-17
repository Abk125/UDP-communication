const dgram = require('dgram')
const readline = require('readline');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks'); 

// ساخت کلاینت UDP
const client = dgram.createSocket('udp4');
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

// پورت و آدرس سرور
let PORT = '';
let HOST = '';
// وضعیت‌ها و داده‌ها
let chatEnabled = true;
const messageBuffer = [];

function displayBufferedMessages() {
  if (messageBuffer.length > 0) {
    while (messageBuffer.length > 0) {
      console.log(messageBuffer.shift());
    }
    messageBuffer=[];
  }

}

function bufferMessage(message) {
  messageBuffer.push(message);
}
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
let n=''
// پیام خوشامدگویی
console.log("--- Welcome to the chat app ---");
function ask() {
  rl.question('Enter IP and port server (e.g. 127.0.0.1:3000): ', (input) => {
    const [ip, ports] = input.split(':');

    if (!ip || !ports) {
      readline.moveCursor(process.stdout, 0, -1);
      readline.clearLine(process.stdout, 0);     
      readline.cursorTo(process.stdout, 0);      
      readline.clearLine(process.stdout, 0);    
      console.log('Invalid input. Please use the format IP:PORT');
      return ask(); // دوباره بپرس و از ادامه جلوگیری کن
    }

    HOST = ip;
    PORT = ports;

    // حالا سوال نام رو داخل callback اینجا بپرس
    rl.question('Enter your name: ', (name) => {
      n = name;
      const encryptedName = Buffer.from(encrypt(name.trim()));

      // ارسال نام کاربری به سرور
      client.send(encryptedName, PORT, HOST, (err) => {
        if (err) {
          console.error('Error sending name:', err);
        } else {
          console.log(`Welcome, ${name}! Start chatting...\n`);
          console.log('Type help to get help....');
          rl.prompt();
        }
      });
    });
  });
}

ask();
  // شروع ارسال پیام
  rl.on('line', (line) => {
    const trimmedLine = line.trim();  
  
    switch (trimmedLine) {
      case 'shutdown':
        const encryptedExitRequest = Buffer.from(encrypt('fast off'));
        startLoading('fasting shutdown');
        client.send(encryptedExitRequest, PORT, HOST, (err) => {
          if (err) console.error('Error sending end message:', err);
          setTimeout(() => {
            stopLoading('Closing client...');
            client.close();
            process.exit();
          }, 3000);
        });
        break;
      case 'sendfile':
      rl.question('enter name user:',(names)=>{
        if (n===names) {
          console.log('user does not exist. Please enter sendfile')
        }else{
        const c=`get ${names}`
        const text=Buffer.from(encrypt(c))
        client.send(text, PORT, HOST, (err) => {
          if (err) console.error('Error sending end message:', err);
        startLoading('Waiting for server response...')
          chatEnabled = false;
          console.log('Chat display disabled while processing requests.');
        })
      }}
    )
    break;

      case 'end':
        const encryptedEndRequest = Buffer.from(encrypt('exit_request'));
        startLoading('Closing client...');
        client.send(encryptedEndRequest, PORT, HOST, (err) => {
          if (err) console.error('Error sending end message:', err);
        });
        break;
        case 'help':
          console.log(`
    Available Commands:
    -------------------
    1. shutdown
       - Description: Gracefully shuts down the client and notifies the server.
       - Example: Type "shutdown" to initiate a fast shutdown process.
    
    2. sendfile
       - Description: Prompts for a username to request a file from the server. 
         If the user does not exist, it suggests retrying.
       - Example: Type "sendfile", then enter the username when prompted.
    
    3. end
       - Description: Sends a request to close the connection with the server.
       - Example: Type "end" to send an exit request to the server.
    
    4. Default (any text)
       - Description: Encrypts and sends any message to the server.
       - Example: Type any message (e.g., "Hello server") to send it.
    
    5. help
       - Description: Displays this help message.
       - Example: Type "help" to view all available commands.
    -------------------
    `);
    break;
      default:
        const encryptedMessage = Buffer.from(encrypt(trimmedLine));
        client.send(encryptedMessage, PORT, HOST, (err) => {
          if (err) {
            console.error('Error sending message:', err);
          } else {
            console.log(`// Message sent //`);
          }
          rl.prompt();
        });
        break;
    }
  });
client.on('message', (msg) => {
  const messageString = msg.toString();

  if (receivingFile) {
    
    if (messageString.startsWith('FILE_CHUNK:')) {
      const headerEndIndex = messageString.indexOf(':', 11);
      const chunkHeader = messageString.slice(0, headerEndIndex);
      const chunkData = msg.slice(headerEndIndex + 1);

      const [_, chunkNumber, totalChunks] = chunkHeader.match(/FILE_CHUNK:(\d+)\/(\d+)/);

      if (parseInt(totalChunks) !== expectedChunks) {
        console.error('Chunk count mismatch!');
        return;
      }

      const chunkIndex = parseInt(chunkNumber) - 1;
      chunkData.copy(fileBuffer, chunkIndex * CHUNK_SIZE);
      receivedChunks++;

      const progress = Math.round((receivedChunks / totalChunks) * 100); 
      const completed = Math.round((receivedChunks / totalChunks) * 20); 
      const progressBar = '='.repeat(completed) + ' '.repeat(20 - completed); 
      process.stdout.write(`\r[${progressBar}] ${progress}%`);
      if (receivedChunks === expectedChunks) {
        const currentDirectory = __dirname;

        const outputFilePath = path.join(currentDirectory, fileName);
        
        // نوشتن فایل در دایرکتوری جاری
        fs.writeFile(outputFilePath, fileBuffer, (err) => {
          if (err) {
            console.error('Error saving file:', err);
          } else {
            console.log(`!!! File saved successfully as ${outputFilePath}`);
            console.log('Chat display re-enabled.');
            chatEnabled = true;
            displayBufferedMessages()

            receivingFile = false; 
          }
        });
      }
    }
    return;
  }

  if (messageString.startsWith('FILE_INFO:')) {
    chatEnabled = false;
          console.log('Chat display disabled while processing requests.');
    const fileInfo = JSON.parse(messageString.slice(10));

    console.log('File info received:', fileInfo);

    fileName = fileInfo.fileName;
    fileExtension = fileInfo.fileExtension;
    expectedChunks = fileInfo.totalChunks;

    fileBuffer = Buffer.alloc(expectedChunks * CHUNK_SIZE);
    receivedChunks = 0;
    receivingFile = true; 
  
  } else {
  // رمزگشایی پیام‌های دیگر
  const decryptedMessage = decrypt(msg.toString());


  switch (true) {
    case decryptedMessage.includes('yes'):
      const { ip, ports } = JSON.parse(decryptedMessage.replace('yes', '').trim());
      stopLoading('Server acceptance !!!');
      rl.question('Send the file? (yes/no): ', (response) => {
        if (response.toLowerCase() === 'yes') {
          rl.question('Enter the file path to send: ', (filePath) => {
            sendFile(filePath, ip, ports);
          });

      }else{
        console.log('Sending the file was canceled !!!');
        chatEnabled = true;
        console.log('Chat display re-enabled.');
        displayBufferedMessages();
      }
    });
      break;
    case decryptedMessage==='send:no':
      stopLoading('Server does not agree --- Apply at another time !!!');
      console.log('Sending the file was canceled !!!');
      chatEnabled = true;
      console.log('Chat display re-enabled.');
      displayBufferedMessages();
      break;
    case decryptedMessage === 'f.':
      console.log('Shutting down server...');
      client.close();
      startLoading('exit in 3sec');
      setTimeout(() => {
        process.exit();
      }, 3000);
      break;

    case decryptedMessage === 'exit_confirmed':
      stopLoading('Server confirmed exit. Closing');
      client.close();
      process.exit();
      break;

    case decryptedMessage === 'exit_denied':
      stopLoading('Server does not agree --- Apply at another time !!!');
      break;

    default:
      if (chatEnabled) {
        console.log(`\n${decryptedMessage}`);
      } else {
        bufferMessage(decryptedMessage);
      }
      rl.prompt();
      break;
  }
}
});

process.on('SIGHUP', () => {
  const encryptedExitRequest = Buffer.from(encrypt('fast off'));
  startLoading('fasting shutdown');
  client.send(encryptedExitRequest, PORT, HOST, (err) => {
    if (err) console.error('Error sending end message:', err);  
  })
});
// مدیریت خطاها
client.on('error', (err) => {
  console.error('Client error:', err);
  client.close();
});

// انیمیشن لودینگ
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
  clearInterval(loadingInterval);
  process.stdout.write(`\r${input}`);
}



const CHUNK_SIZE = 64000; // اندازه هر بخش فایل


function sendFile(s, ip, port) {
   const filePath=s.replace(/\\/g, '/').replace(/"/g,''); 
  
    if (!fs.existsSync(filePath)) {
        console.error('File does not exist. Please enter sendfile');
        return;
    }

    fs.readFile(filePath, (err, fileData) => {
        if (err) {
            console.error('Error reading file:', err);
            return;
        }

        const totalChunks = Math.ceil(fileData.length / CHUNK_SIZE);
        const fileName = filePath.split('/').pop(); 
        const fileExtension = fileName.split('.').pop();
 

        const fileInfo = {
            fileName,
            fileExtension,
            totalChunks,
        };

        const fileInfoMessage = `FILE_INFO:${JSON.stringify(fileInfo)}`;

        // ارسال اطلاعات اولیه فایل
        client.send(fileInfoMessage, port, ip, (err) => {
            if (err) {
                console.error('Error sending file info:', err);
                return;
            }
            console.log('File info sent:', fileInfo);

            sendChunks(fileData, totalChunks, ip, port);
        });
    });
}

function sendChunks(fileData, totalChunks, ip, port) {
  const startTime = performance.now(); 
    let currentChunk = 0;

    function sendNextChunk() {
        if (currentChunk <= totalChunks) {
            const start = currentChunk * CHUNK_SIZE;
            const end = Math.min(start + CHUNK_SIZE, fileData.length);
            const chunk = fileData.slice(start, end);

            const chunkMessage = `FILE_CHUNK:${currentChunk + 1}/${totalChunks}:`;
            const chunkData = Buffer.concat([Buffer.from(chunkMessage), chunk]);

            client.send(chunkData, port, ip, (err) => {
                if (err) {
                    console.error(`Error sending chunk ${currentChunk + 1}:`, err);
                    return;
                }
                const progress = ((currentChunk / totalChunks) * 100).toFixed(2);
                process.stdout.write(`\rProgress: ${progress}% (${currentChunk}/${totalChunks} chunks sent)`); 
                currentChunk++;
                setTimeout(sendNextChunk, 10);  });
        } else {
            console.log('All chunks sent successfully.');
            const endTime = performance.now(); 
            console.log(`File transfer completed in ${(endTime - startTime).toFixed(2)} ms.`);
            chatEnabled = true;
            console.log('Chat display re-enabled.');
            displayBufferedMessages();
        }
    }

    sendNextChunk();
}
let receivingFile = false; 
let fileBuffer = null;
let expectedChunks = 0;
let receivedChunks = 0;
let fileName = '';

