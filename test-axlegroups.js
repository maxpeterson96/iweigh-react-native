const fetch = require('node-fetch');

const BASE_URL = "https://awcloudapi.air-weigh.com/dev/";

async function testAxleGroupsEndpoint() {
  try {
    console.log('Testing /iweigh/axlegroups endpoint...');
    console.log(`URL: ${BASE_URL}iweigh/axlegroups`);
    
    const response = await fetch(`${BASE_URL}iweigh/axlegroups`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        // Note: This request doesn't include auth token, so it may return 401
      }
    });

    console.log('\n--- Response Details ---');
    console.log('Status:', response.status);
    console.log('Status Text:', response.statusText);
    console.log('Headers:', Object.fromEntries(response.headers.entries()));

    const responseText = await response.text();
    console.log('\n--- Response Body ---');
    console.log('Raw response:', responseText);

    // Try to parse as JSON if possible
    try {
      const jsonData = JSON.parse(responseText);
      console.log('\n--- Parsed JSON ---');
      console.log(JSON.stringify(jsonData, null, 2));
    } catch (parseError) {
      console.log('Response is not valid JSON');
    }

  } catch (error) {
    console.error('Error testing endpoint:', error.message);
    if (error.code) {
      console.error('Error code:', error.code);
    }
  }
}

testAxleGroupsEndpoint();
