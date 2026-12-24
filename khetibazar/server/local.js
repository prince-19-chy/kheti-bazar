const express=require('express'),app=require('./app');
const site=express();site.use(express.static('public'));site.use(app);
site.listen(3000,()=>console.log('http://localhost:3000'));
